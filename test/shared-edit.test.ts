import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CSRF_HEADERS, baseEnv, call, resetDb, setupGoogleMock, signIn } from './helpers'
import type { AppEnv } from '../worker/http'

beforeAll(setupGoogleMock)
beforeEach(resetDb)

const OWNER = 'owner@example.com'
const withEnv = (extra: Partial<AppEnv>): AppEnv => ({ DB: baseEnv.DB, FILES: baseEnv.FILES, ...extra })
const ownerEnv = withEnv({ OWNER_EMAIL: OWNER })

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const png = (name: string, size = 64): File => {
  const b = new Uint8Array(size)
  b.set(PNG)
  return new File([b], name, { type: 'image/png' })
}
const body = { title: 'Pasta bake', timeTag: 'Around 1 hr', meals: ['Dinner'], foodTypes: ['Chicken'], notes: 'Bake it' }

const send = (cookie: string, method: string, path: string, payload?: unknown, e: AppEnv = ownerEnv) =>
  call(path, {
    method,
    headers: { cookie, 'content-type': 'application/json', ...(method === 'GET' ? {} : CSRF_HEADERS) },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  }, e)
const sendForm = (cookie: string, method: string, path: string, recipe: unknown, files: File[], e: AppEnv = ownerEnv) => {
  const fd = new FormData()
  fd.set('recipe', JSON.stringify(recipe))
  for (const f of files) fd.append('files', f)
  return call(path, { method, headers: { cookie, ...CSRF_HEADERS }, body: fd }, e)
}

interface F { id: string; canRemove: boolean }
interface R { id: string; addedBy: string; canEdit: boolean; canDelete: boolean; title: string; files: F[] }
const recipeOf = async (res: Response) => ((await res.json()) as { recipe: R }).recipe
const get = async (cookie: string, id: string) => recipeOf(await send(cookie, 'GET', `/api/recipes/${id}`))
const one = async <T>(sql: string, ...binds: unknown[]) => (await baseEnv.DB.prepare(sql).bind(...binds).first<T>())!
const count = async (table: string, where = '1=1', ...binds: unknown[]) =>
  (await one<{ c: number }>(`SELECT COUNT(*) AS c FROM ${table} WHERE ${where}`, ...binds)).c
const objects = async () => (await baseEnv.FILES.list()).objects.length

async function setup() {
  const author = await signIn({ sub: 'author', email: 'author@example.com', name: 'Ann Author' })
  const editor = await signIn({ sub: 'editor', email: 'editor@example.com', name: 'Eddie Editor' })
  const owner = await signIn({ sub: 'owner', email: OWNER, name: 'Olly Owner' })
  return { author, editor, owner }
}
const withFile = async (cookie: string) => recipeOf(await sendForm(cookie, 'POST', '/api/recipes', body, [png('a.png')]))
// Editor adds a file to the recipe (keeping the existing ones) and returns the editor's file id.
async function editorAdds(editor: { cookie: string }, r: R, name = 'e.png', size = 64) {
  const res = await sendForm(editor.cookie, 'PUT', `/api/recipes/${r.id}`, body, [png(name, size)])
  expect(res.status).toBe(200)
  const after = await recipeOf(res)
  const mine = after.files.find((f) => !r.files.some((o) => o.id === f.id))!
  return { after, mine }
}

describe('shared editing', () => {
  it('a non-author can edit; the author is unchanged; canEdit true, canDelete false', async () => {
    const { author, editor } = await setup()
    const r = await withFile(author.cookie)
    const res = await send(editor.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, title: 'Edited', meals: ['Lunch'] })
    expect(res.status).toBe(200)
    const after = await recipeOf(res)
    expect(after).toMatchObject({ title: 'Edited', addedBy: 'Ann', canEdit: true, canDelete: false })
    expect((await one<{ user_id: string }>('SELECT user_id FROM recipes WHERE id = ?', r.id)).user_id).toBe(author.userId)
    const list = (await (await send(editor.cookie, 'GET', '/api/recipes')).json()) as { recipes: R[] }
    expect(list.recipes[0]).toMatchObject({ canEdit: true, canDelete: false })
  })

  it('a missing recipe is still 404 on edit', async () => {
    const { editor } = await setup()
    expect((await send(editor.cookie, 'PUT', '/api/recipes/missing', body)).status).toBe(404)
  })

  it('a non-author cannot delete: 403, recipe, file row and R2 object remain', async () => {
    const { author, editor } = await setup()
    const r = await withFile(author.cookie)
    const res = await send(editor.cookie, 'DELETE', `/api/recipes/${r.id}`)
    expect(res.status).toBe(403)
    expect(await count('recipes')).toBe(1)
    expect(await count('recipe_files')).toBe(1)
    expect(await objects()).toBe(1)
  })

  it('the author and the owner can still delete a recipe that an editor added a file to', async () => {
    const { author, editor, owner } = await setup()
    for (const deleter of [author, owner]) {
      const r = await withFile(author.cookie)
      await editorAdds(editor, r)
      expect((await send(deleter.cookie, 'DELETE', `/api/recipes/${r.id}`)).status).toBe(200)
      expect(await count('recipes')).toBe(0)
      expect(await count('recipe_files')).toBe(0)
      expect(await objects()).toBe(0)
    }
  })
})

describe('shared editing: files', () => {
  it('an editor adds a file, then removes their own; the file is attributed to them', async () => {
    const { author, editor } = await setup()
    const r = await withFile(author.cookie)
    const { after, mine } = await editorAdds(editor, r)
    expect(after.files).toHaveLength(2)
    expect((await one<{ user_id: string }>('SELECT user_id FROM recipe_files WHERE id = ?', mine.id)).user_id).toBe(editor.userId)
    expect((await one<{ user_id: string }>('SELECT user_id FROM recipes WHERE id = ?', r.id)).user_id).toBe(author.userId)
    const res = await send(editor.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, removeFileIds: [mine.id] })
    expect(res.status).toBe(200)
    expect((await recipeOf(res)).files.map((f) => f.id)).toEqual([r.files[0].id])
    expect(await count('recipe_files')).toBe(1)
    expect(await objects()).toBe(1)
  })

  it('an editor removing the author\'s file gets 403 and nothing changes', async () => {
    const { author, editor } = await setup()
    const r = await withFile(author.cookie)
    const res = await send(editor.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, title: 'Changed', removeFileIds: [r.files[0].id] })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: { code: 'forbidden', message: 'You can only remove files you added.' } })
    expect(await count('recipe_files')).toBe(1)
    expect(await objects()).toBe(1)
    expect((await get(author.cookie, r.id)).title).toBe('Pasta bake')
  })

  it('a mixed removal (own and the author\'s) is refused whole, with no new file stored either', async () => {
    const { author, editor } = await setup()
    const r = await withFile(author.cookie)
    const { mine } = await editorAdds(editor, r)
    const res = await sendForm(editor.cookie, 'PUT', `/api/recipes/${r.id}`,
      { ...body, title: 'Changed', removeFileIds: [mine.id, r.files[0].id] }, [png('new.png')])
    expect(res.status).toBe(403)
    expect(await count('recipe_files')).toBe(2)
    expect(await objects()).toBe(2)
    expect((await get(author.cookie, r.id)).title).toBe('Pasta bake')
  })

  it('the author and the owner can remove a file an editor added, and each other\'s', async () => {
    const { author, editor, owner } = await setup()
    const r = await withFile(author.cookie)
    const { mine } = await editorAdds(editor, r)
    expect((await send(author.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, removeFileIds: [mine.id] })).status).toBe(200)
    const { mine: again } = await editorAdds(editor, r, 'e2.png')
    expect((await send(owner.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, removeFileIds: [again.id, r.files[0].id] })).status).toBe(200)
    expect(await count('recipe_files')).toBe(0)
    expect(await objects()).toBe(0)
  })

  it('canRemove is right per role, and no user ids or emails appear in responses', async () => {
    const { author, editor, owner } = await setup()
    const r = await withFile(author.cookie)
    const { mine } = await editorAdds(editor, r)
    const authorsId = r.files[0].id
    const expected: Record<string, [boolean, boolean]> = {} // [author's file, editor's file]
    const views = {
      author: await get(author.cookie, r.id),
      editor: await get(editor.cookie, r.id),
      owner: await get(owner.cookie, r.id),
    }
    expected.author = [true, true]
    expected.editor = [false, true]
    expected.owner = [true, true]
    for (const [who, view] of Object.entries(views)) {
      const flags = [view.files.find((f) => f.id === authorsId)!.canRemove, view.files.find((f) => f.id === mine.id)!.canRemove]
      expect(flags, who).toEqual(expected[who])
    }
    // A third user (neither uploader nor author) can remove neither.
    const other = await signIn({ sub: 'other', email: 'other@example.com', name: 'Otto Other' })
    expect((await get(other.cookie, r.id)).files.map((f) => f.canRemove)).toEqual([false, false])
    const text = JSON.stringify(views) + JSON.stringify(await (await send(editor.cookie, 'GET', '/api/recipes')).json())
    for (const secret of [author.userId, editor.userId, owner.userId, 'author@example.com', 'editor@example.com', OWNER, 'user_id', 'userId']) {
      expect(text).not.toContain(secret)
    }
  })
})

describe('shared editing: limits', () => {
  it('a non-author edit leaves the author\'s recipe count unchanged and the editor\'s at zero', async () => {
    const { author, editor } = await setup()
    const r = await withFile(author.cookie)
    expect((await send(editor.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, title: 'Edited' })).status).toBe(200)
    expect(await count('recipes', 'user_id = ?', author.userId)).toBe(1)
    expect(await count('recipes', 'user_id = ?', editor.userId)).toBe(0)
  })

  it('an editor at their own recipe cap can still edit another user\'s recipe', async () => {
    const { author, editor } = await setup()
    const r = await withFile(author.cookie)
    const small = withEnv({ MAX_USER_RECIPES: '1' })
    expect((await send(editor.cookie, 'POST', '/api/recipes', body, small)).status).toBe(201)
    expect((await send(editor.cookie, 'POST', '/api/recipes', body, small)).status).toBe(409)
    expect((await send(editor.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, title: 'Still ok' }, small)).status).toBe(200)
    expect(await count('recipes')).toBe(2)
  })

  it('an editor\'s upload counts against the editor\'s storage, not the author\'s', async () => {
    const { author, editor } = await setup()
    const r = await withFile(author.cookie)
    await editorAdds(editor, r, 'big.png', 1000)
    const sum = (id: string) => one<{ s: number | null }>('SELECT SUM(size) AS s FROM recipe_files WHERE user_id = ?', id)
    expect((await sum(editor.userId)).s).toBe(1000)
    expect((await sum(author.userId)).s).toBe(64)
    // The editor's own storage cap refuses a further upload even though the author has plenty of room.
    const tight = withEnv({ OWNER_EMAIL: OWNER, MAX_USER_STORAGE_BYTES: '1050' })
    const res = await sendForm(editor.cookie, 'PUT', `/api/recipes/${r.id}`, body, [png('more.png', 100)], tight)
    expect(res.status).toBe(409)
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('user_storage_limit_reached')
    expect(await count('recipe_files')).toBe(2)
    // Removing their own file frees the editor's quota, so a replacement in the same edit fits.
    const mine = (await get(editor.cookie, r.id)).files.find((f) => f.canRemove && f.id !== r.files[0].id)!
    const swap = await sendForm(editor.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, removeFileIds: [mine.id] }, [png('swap.png', 1000)], tight)
    expect(swap.status).toBe(200)
    expect((await sum(editor.userId)).s).toBe(1000)
  })

  it('the write rate limit applies to the editor, per user', async () => {
    const { author, editor } = await setup()
    const r = await withFile(author.cookie)
    const small = withEnv({ OWNER_EMAIL: OWNER, WRITE_RATE_PER_MINUTE: '2' })
    expect((await send(editor.cookie, 'PUT', `/api/recipes/${r.id}`, body, small)).status).toBe(200)
    expect((await send(editor.cookie, 'PUT', `/api/recipes/${r.id}`, body, small)).status).toBe(200)
    expect((await send(editor.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, title: 'Third' }, small)).status).toBe(429)
    expect((await get(author.cookie, r.id)).title).toBe('Pasta bake')
  })
})

describe('last edited by', () => {
  interface LE { lastEditedBy: string | null; lastEditedAt: string | null; addedBy: string }
  const le = async (res: Response) => ((await res.json()) as { recipe: LE }).recipe
  const rowOf = (id: string) => one<{ last_edited_by: string | null; user_id: string; updated_at: number }>('SELECT last_edited_by, user_id, updated_at FROM recipes WHERE id = ?', id)

  it('a new recipe has null, on create and on GET', async () => {
    const { author } = await setup()
    const created = await sendForm(author.cookie, 'POST', '/api/recipes', body, [])
    const r = await le(created)
    expect(r.lastEditedBy).toBeNull()
    expect(r.lastEditedAt).toBeNull()
    const got = await le(await send(author.cookie, 'GET', `/api/recipes/${(await rowOfFirst()).id}`))
    expect(got.lastEditedBy).toBeNull()
  })
  const rowOfFirst = () => one<{ id: string }>('SELECT id FROM recipes LIMIT 1')

  it('an author edit sets it to the author\'s first name, with the edit time', async () => {
    const { author } = await setup()
    const r = await withFile(author.cookie)
    const res = await send(author.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, title: 'Changed' })
    const after = await le(res)
    expect(after.lastEditedBy).toBe('Ann')
    const row = await rowOf(r.id)
    expect(after.lastEditedAt).toBe(new Date(row.updated_at).toISOString())
    expect((await le(await send(author.cookie, 'GET', `/api/recipes/${r.id}`))).lastEditedBy).toBe('Ann')
  })

  it('a non-author edit sets the editor, keeps "Added by" and the author pin; a later author edit takes over', async () => {
    const { author, editor } = await setup()
    const r = await withFile(author.cookie)
    const after = await le(await send(editor.cookie, 'PUT', `/api/recipes/${r.id}`, body))
    expect(after.lastEditedBy).toBe('Eddie')
    expect(after.addedBy).toBe('Ann')
    const row = await rowOf(r.id)
    expect(row.last_edited_by).toBe(editor.userId)
    expect(row.user_id).toBe(author.userId)
    const back = await le(await send(author.cookie, 'PUT', `/api/recipes/${r.id}`, body))
    expect(back.lastEditedBy).toBe('Ann')
  })

  it('list responses and responses overall carry no editor id or email', async () => {
    const { author, editor } = await setup()
    const r = await withFile(author.cookie)
    const put = await (await send(editor.cookie, 'PUT', `/api/recipes/${r.id}`, body)).text()
    const list = await (await send(author.cookie, 'GET', '/api/recipes')).text()
    const one1 = await (await send(author.cookie, 'GET', `/api/recipes/${r.id}`)).text()
    for (const t of [put, list, one1]) {
      expect(t).not.toContain(editor.userId)
      expect(t).not.toContain('editor@example.com')
      expect(t).not.toContain('Eddie Editor')
    }
    expect(list).not.toContain('lastEdited')
  })

  it('a failed (rejected) edit does not change it', async () => {
    const { author, editor } = await setup()
    const r = await withFile(author.cookie)
    const bad = await send(editor.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, title: '' })
    expect(bad.status).toBe(400)
    expect((await rowOf(r.id)).last_edited_by).toBeNull()
  })

  it('the share preview does not mention it', async () => {
    const { author, editor } = await setup()
    const r = await withFile(author.cookie)
    await send(editor.cookie, 'PUT', `/api/recipes/${r.id}`, body)
    const text = await (await call(`/r/${r.id}`, {}, ownerEnv)).text()
    expect(text).not.toContain('Eddie')
  })

  it('deleting the editor\'s user row sets it to NULL; the recipe and reads survive', async () => {
    const { author, editor } = await setup()
    const r = await withFile(author.cookie)
    await send(editor.cookie, 'PUT', `/api/recipes/${r.id}`, body)
    await baseEnv.DB.prepare('DELETE FROM users WHERE id = ?').bind(editor.userId).run()
    const row = await rowOf(r.id)
    expect(row.last_edited_by).toBeNull()
    const got = await le(await send(author.cookie, 'GET', `/api/recipes/${r.id}`))
    expect(got.lastEditedBy).toBeNull()
    expect(got.lastEditedAt).toBeNull()
  })
})
