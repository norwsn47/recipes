// Recipe CRUD, list, filter and search. Every handler runs after CSRF and session checks.
import { checkFiles, deleteObjects, fileInsert, isFileCapError, recipeTooLarge, storeFiles } from './files'
import type { FileRow, IncomingFile } from './files'
import { errorResponse, json } from './http'
import type { AppEnv } from './http'
import {
  MAX_FILES_PER_RECIPE, MAX_MULTIPART_BYTES, maxUserRecipes, rateLimitedResponse, recipeLimitMessage,
  takeWriteToken,
} from './limits'
import {
  FOOD_TYPES, MAX_BODY_BYTES, MEALS, OCCASIONS, isFoodType, isMeal, isOccasion, isTimeTag, sortFoodTypes, sortMeals,
  sortOccasions, validateRecipeInput,
} from './recipe-validation'
import type { FoodType, Meal, Occasion, RecipeInput, TimeTag } from './recipe-validation'
import { isSiteOwner } from './session'
import type { SessionUser } from './session'

const MAX_SEARCH_LENGTH = 100
const MAX_LIST_ROWS = 1000 // sanity ceiling; each user may have up to 500 recipes

interface RecipeRow {
  id: string
  user_id: string
  title: string
  time_tag: TimeTag
  link: string | null
  notes: string | null
  created_at: number
  updated_at: number
  added_by: string
  meals: string | null
  food_types: string | null
  occasions: string | null
  has_files: number
  favourite: number
  viewed_at: number | null
}

const SELECT_RECIPE = `
  SELECT r.id, r.user_id, r.title, r.time_tag, r.link, r.notes, r.created_at, r.updated_at,
         u.name AS added_by,
         (SELECT group_concat(meal) FROM recipe_meals WHERE recipe_id = r.id) AS meals,
         (SELECT group_concat(food_type) FROM recipe_food_types WHERE recipe_id = r.id) AS food_types,
         (SELECT group_concat(occasion) FROM recipe_occasions WHERE recipe_id = r.id) AS occasions,
         EXISTS (SELECT 1 FROM recipe_files WHERE recipe_id = r.id) AS has_files,
         EXISTS (SELECT 1 FROM favourites fv WHERE fv.recipe_id = r.id AND fv.user_id = ?) AS favourite,
         (SELECT viewed_at FROM recipe_views rv WHERE rv.recipe_id = r.id AND rv.user_id = ?) AS viewed_at
  FROM recipes r JOIN users u ON u.id = r.user_id`

/** Same rule as firstName in src/lib/format.ts: the first word, or the whole name if there is none. */
const firstName = (name: string): string => name.trim().split(/\s+/)[0] || name

function summary(row: RecipeRow, user: SessionUser, owner: boolean) {
  return {
    id: row.id,
    title: row.title,
    timeTag: row.time_tag,
    meals: sortMeals((row.meals ?? '').split(',')),
    foodTypes: sortFoodTypes((row.food_types ?? '').split(',')),
    occasions: sortOccasions((row.occasions ?? '').split(',')),
    addedBy: firstName(row.added_by), // first name only; the full name and owner id never leave the server
    canEdit: true, // any signed-in user may edit an existing recipe
    canDelete: row.user_id === user.id || owner, // the author, or the site owner
    createdAt: new Date(row.created_at).toISOString(),
    link: row.link,
    hasFiles: row.has_files === 1,
    favourite: row.favourite === 1, // the signed-in user's own state only
    viewedAt: row.viewed_at === null ? null : new Date(row.viewed_at).toISOString(), // likewise: never another user's
  }
}

/** canRemove: the uploader, the recipe's author or the site owner. Uploader ids are never sent. */
const fileView = (row: RecipeRow, user: SessionUser, owner: boolean, f: FileRow) => ({
  id: f.id,
  name: f.original_name,
  contentType: f.content_type,
  size: f.size,
  url: `/api/recipes/${row.id}/files/${f.id}`,
  canRemove: f.user_id === user.id || row.user_id === user.id || owner,
})

const detail = (row: RecipeRow, user: SessionUser, owner: boolean, files: FileRow[]) => ({
  ...summary(row, user, owner),
  notes: row.notes,
  files: files.map((f) => fileView(row, user, owner, f)),
})

const validationError = (errors: Record<string, string>): Response =>
  json(
    { error: { code: 'validation_failed', message: Object.values(errors).join(' '), fields: errors } },
    400,
  )

// A body past the limit means the files alone are over 25 MB, so it gets the recipe-total refusal.
const uploadTooLarge = recipeTooLarge

/** Parses the recipe JSON text defensively. Returns a Response on failure. */
function parseJson(text: string): { body: unknown } | Response {
  if (text.length > MAX_BODY_BYTES) return errorResponse(413, 'payload_too_large', 'Request is too large.')
  try {
    return { body: JSON.parse(text) as unknown }
  } catch {
    return errorResponse(400, 'invalid_json', 'Request body must be valid JSON.')
  }
}

async function readJson(request: Request): Promise<{ body: unknown } | Response> {
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > MAX_BODY_BYTES) return errorResponse(413, 'payload_too_large', 'Request is too large.')
  let text: string
  try {
    text = await request.text()
  } catch {
    return errorResponse(400, 'invalid_json', 'Request body could not be read.')
  }
  return parseJson(text)
}

/**
 * multipart/form-data: field "recipe" (the same JSON as a JSON request) plus zero or more "files"
 * parts. The declared length is checked before a byte is read. A body with no usable length is
 * counted as it streams and cut off at the limit. formData() runs natively in the runtime, so the
 * Worker's own JavaScript never touches the file bytes (see the CPU note in the handoff).
 */
async function readMultipart(request: Request): Promise<{ body: unknown; files: File[] } | Response> {
  const lengthHeader = request.headers.get('content-length')
  const declared = lengthHeader === null ? NaN : Number(lengthHeader)
  if (declared > MAX_MULTIPART_BYTES) return uploadTooLarge()
  if (!request.body) return errorResponse(400, 'invalid_upload', 'The upload could not be read.')

  let source: ReadableStream<Uint8Array> = request.body
  let overLimit = false
  if (!Number.isFinite(declared)) {
    let seen = 0
    source = source.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        seen += chunk.byteLength
        if (seen > MAX_MULTIPART_BYTES) {
          overLimit = true
          controller.error(new Error('upload too large'))
        } else controller.enqueue(chunk)
      },
    }))
  }
  let form: FormData
  try {
    form = await new Response(source, {
      headers: { 'content-type': request.headers.get('content-type') ?? '' },
    }).formData()
  } catch {
    return overLimit ? uploadTooLarge() : errorResponse(400, 'invalid_upload', 'The upload could not be read.')
  }

  const recipe = form.get('recipe')
  if (typeof recipe !== 'string') return errorResponse(400, 'invalid_upload', 'The upload is missing the recipe fields.')
  const parsed = parseJson(recipe)
  if (parsed instanceof Response) return parsed
  const parts = form.getAll('files')
  const files = parts.filter((p): p is File => typeof p !== 'string')
  if (files.length !== parts.length) return errorResponse(400, 'invalid_upload', 'Files must be sent as file uploads.')
  return { body: parsed.body, files }
}

const readRequest = (request: Request): Promise<{ body: unknown; files: File[] } | Response> =>
  (request.headers.get('content-type') ?? '').toLowerCase().startsWith('multipart/form-data')
    ? readMultipart(request)
    : readJson(request).then((r) => (r instanceof Response ? r : { body: r.body, files: [] }))

// The first two binds are always the session user id (the favourite flag and viewed_at in SELECT_RECIPE).
async function fetchRecipe(env: AppEnv, userId: string, id: string): Promise<RecipeRow | null> {
  return env.DB.prepare(`${SELECT_RECIPE} WHERE r.id = ?`).bind(userId, userId, id).first<RecipeRow>()
}

async function loadFiles(env: AppEnv, recipeId: string): Promise<FileRow[]> {
  const { results } = await env.DB.prepare(
    'SELECT * FROM recipe_files WHERE recipe_id = ? ORDER BY created_at, rowid',
  ).bind(recipeId).all<FileRow>()
  return results
}

/** The recipe as the client sees it (with its files), or null if it is gone. */
async function recipeView(env: AppEnv, user: SessionUser, id: string) {
  const [row, files, edited] = await Promise.all([fetchRecipe(env, user.id, id), loadFiles(env, id), loadLastEdit(env, id)])
  return row ? { ...detail(row, user, isSiteOwner(env, user), files), ...edited } : null
}

/**
 * "Last edited by" for the single-recipe responses only (list endpoints stay join-free). The editor's
 * first name and the recipe's updated_at, or nulls when never edited or the editor's account is gone
 * (the inner join finds no user, and the column is also SET NULL on delete). Never an id or email.
 */
async function loadLastEdit(env: AppEnv, id: string): Promise<{ lastEditedBy: string | null; lastEditedAt: string | null }> {
  const row = await env.DB.prepare(
    'SELECT u.name AS name, r.updated_at AS updated_at FROM recipes r JOIN users u ON u.id = r.last_edited_by WHERE r.id = ?',
  ).bind(id).first<{ name: string; updated_at: number }>()
  return row ? { lastEditedBy: firstName(row.name), lastEditedAt: new Date(row.updated_at).toISOString() } : { lastEditedBy: null, lastEditedAt: null }
}

/** GET /api/recipes?time=&meal=&foodType=&occasion=&q=&favourites=1 */
export async function listRecipes(request: Request, env: AppEnv, user: SessionUser): Promise<Response> {
  const params = new URL(request.url).searchParams
  const where: string[] = []
  const binds: unknown[] = [user.id, user.id] // first two: the favourite flag and viewed_at in SELECT_RECIPE

  const time = params.get('time')
  if (time !== null && time !== '') {
    if (!isTimeTag(time)) return errorResponse(400, 'invalid_filter', 'Unknown time tag.')
    where.push('r.time_tag = ?')
    binds.push(time)
  }

  // meal and foodType: one value each. Empty means no filter. Both AND with every other filter.
  const meal = params.get('meal')
  if (meal !== null && meal !== '') {
    if (!isMeal(meal)) return errorResponse(400, 'invalid_filter', `Meal must be one of: ${MEALS.join(', ')}.`)
    where.push('EXISTS (SELECT 1 FROM recipe_meals m WHERE m.recipe_id = r.id AND m.meal = ?)')
    binds.push(meal)
  }
  const foodType = params.get('foodType')
  if (foodType !== null && foodType !== '') {
    if (!isFoodType(foodType)) return errorResponse(400, 'invalid_filter', `Food type must be one of: ${FOOD_TYPES.join(', ')}.`)
    where.push('EXISTS (SELECT 1 FROM recipe_food_types t WHERE t.recipe_id = r.id AND t.food_type = ?)')
    binds.push(foodType)
  }
  const occasion = params.get('occasion')
  if (occasion !== null && occasion !== '') {
    if (!isOccasion(occasion)) return errorResponse(400, 'invalid_filter', `Occasion must be one of: ${OCCASIONS.join(', ')}.`)
    where.push('EXISTS (SELECT 1 FROM recipe_occasions o WHERE o.recipe_id = r.id AND o.occasion = ?)')
    binds.push(occasion)
  }

  // favourites=1 keeps only the session user's own favourites. Any other value is no filter.
  if (params.get('favourites') === '1') {
    where.push('EXISTS (SELECT 1 FROM favourites f2 WHERE f2.recipe_id = r.id AND f2.user_id = ?)')
    binds.push(user.id)
  }

  const q = (params.get('q') ?? '').trim().slice(0, MAX_SEARCH_LENGTH).toLowerCase()

  const sql = `${SELECT_RECIPE} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY r.created_at DESC, r.rowid DESC LIMIT ${MAX_LIST_ROWS}`
  const { results } = await env.DB.prepare(sql).bind(...binds).all<RecipeRow>()

  // Title search is done here, not with SQL LIKE: SQLite LIKE only folds ASCII case, and a plain
  // substring test needs no wildcard escaping, so "%" and "_" in q are ordinary characters.
  const rows = q ? results.filter((r) => r.title.toLowerCase().includes(q)) : results
  return json({ recipes: rows.map((r) => summary(r, user, isSiteOwner(env, user))) })
}

export async function getRecipe(env: AppEnv, user: SessionUser, id: string): Promise<Response> {
  const recipe = await recipeView(env, user, id)
  if (!recipe) return errorResponse(404, 'not_found', 'Recipe not found')
  await recordView(env, user, id)
  return json({ recipe })
}

/**
 * Upserts the signed-in user's view of a recipe (one row per user and recipe). Deliberately not
 * behind takeWriteToken: opening a recipe is a read from the user's side. Guarded on the recipe
 * still existing, and a failure is logged and swallowed so it can never break the page.
 */
async function recordView(env: AppEnv, user: SessionUser, id: string): Promise<void> {
  try {
    await env.DB.prepare(
      `INSERT INTO recipe_views (user_id, recipe_id, viewed_at)
       SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM recipes WHERE id = ?2)
       ON CONFLICT (user_id, recipe_id) DO UPDATE SET viewed_at = excluded.viewed_at`,
    ).bind(user.id, id, Date.now()).run()
  } catch (err) {
    console.error('recording a recipe view failed', err instanceof Error ? err.message : 'unknown error')
  }
}

// Guarded on the recipe existing, so a failed (capped) insert leaves no stray rows.
const mealInserts = (env: AppEnv, id: string, meals: Meal[]) =>
  meals.map((m) =>
    env.DB.prepare(
      'INSERT INTO recipe_meals (recipe_id, meal) SELECT ?1, ?2 WHERE EXISTS (SELECT 1 FROM recipes WHERE id = ?1)',
    ).bind(id, m),
  )

const foodTypeInserts = (env: AppEnv, id: string, foodTypes: FoodType[]) =>
  foodTypes.map((t) =>
    env.DB.prepare(
      'INSERT INTO recipe_food_types (recipe_id, food_type) SELECT ?1, ?2 WHERE EXISTS (SELECT 1 FROM recipes WHERE id = ?1)',
    ).bind(id, t),
  )

const occasionInserts = (env: AppEnv, id: string, occasions: Occasion[]) =>
  occasions.map((o) =>
    env.DB.prepare(
      'INSERT INTO recipe_occasions (recipe_id, occasion) SELECT ?1, ?2 WHERE EXISTS (SELECT 1 FROM recipes WHERE id = ?1)',
    ).bind(id, o),
  )

const FILES_CHANGED = () =>
  errorResponse(409, 'conflict', 'Your files changed while saving. Try again.')

export async function createRecipe(request: Request, env: AppEnv, user: SessionUser): Promise<Response> {
  if (!(await takeWriteToken(env, user.id))) return rateLimitedResponse()
  const parsed = await readRequest(request)
  if (parsed instanceof Response) return parsed
  const v = validateRecipeInput(parsed.body, parsed.files.length)
  if (!v.ok) return validationError(v.errors)
  const input: RecipeInput = v.value

  const id = crypto.randomUUID()
  const max = maxUserRecipes(env)
  if (parsed.files.length > 0) {
    // Cheap early refusal so a capped user's files are not written to R2 for nothing. The INSERT
    // below still enforces the cap atomically.
    const own = await env.DB.prepare('SELECT COUNT(*) AS c FROM recipes WHERE user_id = ?').bind(user.id).first<{ c: number }>()
    if ((own?.c ?? 0) >= max) return errorResponse(409, 'recipe_limit_reached', recipeLimitMessage(max))
  }
  const checked = await checkFiles(env, user.id, id, parsed.files, { count: 0, bytes: 0 }, 0)
  if (!checked.ok) return checked.response
  const { incoming } = checked

  // R2 first, D1 second: if anything after this fails the objects are deleted again, and a
  // recipe row is never visible without its files.
  const stored = await storeFiles(env, incoming)
  if (stored) return stored
  const keys = incoming.map((f) => f.key)

  const now = Date.now()
  let inserted
  try {
    // The recipe cap and the file caps are checked inside the statements themselves, so two
    // simultaneous creates cannot both pass. A file cap failure rolls the whole batch back.
    ;[inserted] = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO recipes (id, user_id, title, time_tag, link, notes, created_at, updated_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7
         WHERE (SELECT COUNT(*) FROM recipes WHERE user_id = ?2) < ?8`,
      ).bind(id, user.id, input.title, input.timeTag, input.link, input.notes, now, max),
      ...mealInserts(env, id, input.meals),
      ...foodTypeInserts(env, id, input.foodTypes),
      ...occasionInserts(env, id, input.occasions),
      ...incoming.map((f) => fileInsert(env, id, user.id, user.id, now, f)),
    ])
  } catch (err) {
    await deleteObjects(env, keys, 'create failed')
    if (!isFileCapError(err)) throw err
    const again = await checkFiles(env, user.id, id, parsed.files, { count: 0, bytes: 0 }, 0)
    return again.ok ? FILES_CHANGED() : again.response
  }
  if (inserted.meta.changes === 0) {
    await deleteObjects(env, keys, 'recipe limit')
    return errorResponse(409, 'recipe_limit_reached', recipeLimitMessage(max))
  }
  const recipe = await recipeView(env, user, id)
  if (!recipe) throw new Error('created recipe not found')
  return json({ recipe }, 201)
}

/** Existence only (404): any signed-in user may edit. Writes still pin to row.user_id, the author. */
async function loadForEdit(
  env: AppEnv, user: SessionUser, id: string,
): Promise<{ row: RecipeRow } | Response> {
  const row = await fetchRecipe(env, user.id, id)
  if (!row) return errorResponse(404, 'not_found', 'Recipe not found')
  return { row }
}

/** Existence first (404), then authorship or site owner (403). Deleting stays with them alone. */
async function loadForDelete(
  env: AppEnv, user: SessionUser, id: string,
): Promise<{ row: RecipeRow } | Response> {
  const loaded = await loadForEdit(env, user, id)
  if (loaded instanceof Response) return loaded
  if (loaded.row.user_id !== user.id && !isSiteOwner(env, user)) {
    return errorResponse(403, 'forbidden', 'You can only delete recipes you added.')
  }
  return loaded
}

/**
 * removeFileIds (optional array of file ids of this recipe) -> the rows to remove, or a Response.
 * canRemoveAny (the author or site owner) may remove any file; anyone else only files they uploaded,
 * and one foreign file refuses the whole request.
 */
function resolveRemovals(body: unknown, existing: FileRow[], userId: string, canRemoveAny: boolean): FileRow[] | Response {
  const raw = typeof body === 'object' && body !== null ? (body as Record<string, unknown>).removeFileIds : undefined
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw) || raw.length > MAX_FILES_PER_RECIPE || !raw.every((x) => typeof x === 'string')) {
    return validationError({ removeFileIds: 'removeFileIds must be a list of file ids.' })
  }
  const ids = new Set(raw as string[])
  const removing = existing.filter((f) => ids.has(f.id))
  if (removing.length !== ids.size) {
    return validationError({ removeFileIds: 'One of the files to remove is not part of this recipe.' })
  }
  if (!canRemoveAny && removing.some((f) => f.user_id !== userId)) {
    return errorResponse(403, 'forbidden', 'You can only remove files you added.')
  }
  return removing
}

export async function updateRecipe(
  request: Request, env: AppEnv, user: SessionUser, id: string,
): Promise<Response> {
  if (!(await takeWriteToken(env, user.id))) return rateLimitedResponse()
  const owned = await loadForEdit(env, user, id)
  if (owned instanceof Response) return owned
  const authorId = owned.row.user_id
  const parsed = await readRequest(request)
  if (parsed instanceof Response) return parsed

  const existing = await loadFiles(env, id)
  const removing = resolveRemovals(parsed.body, existing, user.id, authorId === user.id || isSiteOwner(env, user))
  if (removing instanceof Response) return removing
  const removeIds = new Set(removing.map((f) => f.id))
  const kept = existing.filter((f) => !removeIds.has(f.id))
  const remaining = { count: kept.length, bytes: kept.reduce((n, f) => n + f.size, 0) }
  const removedBytes = removing.reduce((n, f) => n + f.size, 0)
  const removedOwnBytes = removing.filter((f) => f.user_id === user.id).reduce((n, f) => n + f.size, 0)

  // Content rule counts the files left AFTER this edit (kept + new).
  const v = validateRecipeInput(parsed.body, remaining.count + parsed.files.length)
  if (!v.ok) return validationError(v.errors)
  const input = v.value

  const checked = await checkFiles(env, user.id, id, parsed.files, remaining, removedBytes, removedOwnBytes)
  if (!checked.ok) return checked.response
  const { incoming } = checked
  const stored = await storeFiles(env, incoming)
  if (stored) return stored
  const newKeys = incoming.map((f) => f.key)

  const now = Date.now()
  let updated
  try {
    ;[updated] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE recipes SET title = ?, time_tag = ?, link = ?, notes = ?, updated_at = ?, last_edited_by = ?
         WHERE id = ? AND user_id = ?`,
      ).bind(input.title, input.timeTag, input.link, input.notes, now, user.id, id, authorId),
      env.DB.prepare('DELETE FROM recipe_meals WHERE recipe_id = ?1 AND EXISTS (SELECT 1 FROM recipes WHERE id = ?1 AND user_id = ?2)').bind(id, authorId),
      env.DB.prepare('DELETE FROM recipe_food_types WHERE recipe_id = ?1 AND EXISTS (SELECT 1 FROM recipes WHERE id = ?1 AND user_id = ?2)').bind(id, authorId),
      env.DB.prepare('DELETE FROM recipe_occasions WHERE recipe_id = ?1 AND EXISTS (SELECT 1 FROM recipes WHERE id = ?1 AND user_id = ?2)').bind(id, authorId),
      ...mealInserts(env, id, input.meals),
      ...foodTypeInserts(env, id, input.foodTypes),
      ...occasionInserts(env, id, input.occasions),
      // Removals come before inserts so the freed bytes count for the new files' cap checks.
      ...removing.map((f) =>
        // Keyed on the recipe (guarded by its author), not the uploader, so the author and the
        // owner can each remove files the other added.
        env.DB.prepare(
          'DELETE FROM recipe_files WHERE id = ?1 AND recipe_id = ?2 AND EXISTS (SELECT 1 FROM recipes WHERE id = ?2 AND user_id = ?3)',
        ).bind(f.id, id, authorId)),
      ...incoming.map((f: IncomingFile) => fileInsert(env, id, user.id, authorId, now, f)),
    ])
  } catch (err) {
    await deleteObjects(env, newKeys, 'edit failed')
    if (!isFileCapError(err)) throw err
    const again = await checkFiles(env, user.id, id, parsed.files, remaining, removedBytes, removedOwnBytes)
    return again.ok ? FILES_CHANGED() : again.response
  }
  if (updated.meta.changes === 0) {
    await deleteObjects(env, newKeys, 'recipe gone')
    return errorResponse(404, 'not_found', 'Recipe not found')
  }
  // Committed. Only now are the removed files deleted from R2; a failure is logged, not raised.
  await deleteObjects(env, removing.map((f) => f.r2_key), 'file removed in edit')
  const recipe = await recipeView(env, user, id)
  if (!recipe) return errorResponse(404, 'not_found', 'Recipe not found')
  return json({ recipe })
}

export async function deleteRecipe(env: AppEnv, user: SessionUser, id: string): Promise<Response> {
  if (!(await takeWriteToken(env, user.id))) return rateLimitedResponse()
  const owned = await loadForDelete(env, user, id)
  if (owned instanceof Response) return owned
  // Keys are read before the row goes (the file rows cascade away with it).
  const keys = (await loadFiles(env, id)).map((f) => f.r2_key)
  const res = await env.DB.prepare('DELETE FROM recipes WHERE id = ? AND user_id = ?').bind(id, owned.row.user_id).run()
  // Record first, files second. If R2 fails the user still sees success and the failure is logged.
  if (res.meta.changes > 0) await deleteObjects(env, keys, 'recipe deleted')
  return json({ ok: true })
}

const favouriteState = (favourite: boolean): Response => json({ favourite })

/**
 * PUT /api/recipes/:id/favourite. Idempotent. Any signed-in user may favourite any recipe. The
 * insert is guarded on the recipe still existing, so a delete racing this call gives a 404 and
 * never a foreign key error. Touches only the favourites table (not the recipe row or any cap).
 */
export async function setFavourite(env: AppEnv, user: SessionUser, id: string): Promise<Response> {
  if (!(await takeWriteToken(env, user.id))) return rateLimitedResponse()
  const res = await env.DB.prepare(
    `INSERT OR IGNORE INTO favourites (user_id, recipe_id, created_at)
     SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM recipes WHERE id = ?2)`,
  ).bind(user.id, id, Date.now()).run()
  if (res.meta.changes === 0) {
    // Either already a favourite (a no-op) or the recipe does not exist.
    const exists = await env.DB.prepare('SELECT 1 AS x FROM recipes WHERE id = ?').bind(id).first()
    if (!exists) return errorResponse(404, 'not_found', 'Recipe not found')
  }
  return favouriteState(true)
}

/** DELETE /api/recipes/:id/favourite. Idempotent: un-favouriting a non-favourite is a 200 no-op. */
export async function clearFavourite(env: AppEnv, user: SessionUser, id: string): Promise<Response> {
  if (!(await takeWriteToken(env, user.id))) return rateLimitedResponse()
  const exists = await env.DB.prepare('SELECT 1 AS x FROM recipes WHERE id = ?').bind(id).first()
  if (!exists) return errorResponse(404, 'not_found', 'Recipe not found')
  await env.DB.prepare('DELETE FROM favourites WHERE user_id = ? AND recipe_id = ?').bind(user.id, id).run()
  return favouriteState(false)
}
