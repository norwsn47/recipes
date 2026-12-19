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

interface R { id: string; title: string; addedBy: string; canEdit: boolean; files: { id: string }[] }
const recipeOf = async (res: Response) => ((await res.json()) as { recipe: R }).recipe
const made = async (cookie: string, over: Record<string, unknown> = {}) =>
  recipeOf(await send(cookie, 'POST', '/api/recipes', { ...body, ...over }))
const one = async <T>(sql: string, ...binds: unknown[]) => (await baseEnv.DB.prepare(sql).bind(...binds).first<T>())!
const count = async (table: string) => (await one<{ c: number }>(`SELECT COUNT(*) AS c FROM ${table}`)).c
const objects = async () => (await baseEnv.FILES.list()).objects.length

async function setup() {
  const author = await signIn({ sub: 'author', email: 'author@example.com', name: 'Ann Author' })
  const owner = await signIn({ sub: 'owner', email: OWNER, name: 'Olly Owner' })
  return { author, owner }
}

describe('site owner (OWNER_EMAIL)', () => {
  it('canEdit is true for the owner on another user\'s recipe, in detail and list', async () => {
    const { author, owner } = await setup()
    const r = await made(author.cookie)
    const detail = await recipeOf(await send(owner.cookie, 'GET', `/api/recipes/${r.id}`))
    expect(detail.canEdit).toBe(true)
    const list = (await (await send(owner.cookie, 'GET', '/api/recipes')).json()) as { recipes: R[] }
    expect(list.recipes[0].canEdit).toBe(true)
  })

  it('owner can edit another user\'s recipe; the author stays unchanged', async () => {
    const { author, owner } = await setup()
    const r = await made(author.cookie)
    const res = await send(owner.cookie, 'PUT', `/api/recipes/${r.id}`, {
      ...body, title: 'Owner title', meals: ['Lunch', 'Baking'], foodTypes: ['Fish'],
    })
    expect(res.status).toBe(200)
    const after = await recipeOf(res)
    expect(after.title).toBe('Owner title')
    expect(after.addedBy).toBe('Ann')
    const row = await one<{ user_id: string }>('SELECT user_id FROM recipes WHERE id = ?', r.id)
    expect(row.user_id).toBe(author.userId)
    expect(await count('recipe_meals')).toBe(2)
    expect(await count('recipe_food_types')).toBe(1)
    // The author can still edit afterwards.
    const again = await send(author.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, title: 'Author again' })
    expect(again.status).toBe(200)
  })

  it('owner can delete another user\'s recipe; children, files and R2 objects go', async () => {
    const { author, owner } = await setup()
    const created = await sendForm(author.cookie, 'POST', '/api/recipes', body, [png('a.png')])
    const r = await recipeOf(created)
    expect(await objects()).toBe(1)
    const res = await send(owner.cookie, 'DELETE', `/api/recipes/${r.id}`)
    expect(res.status).toBe(200)
    expect(await count('recipes')).toBe(0)
    expect(await count('recipe_meals')).toBe(0)
    expect(await count('recipe_files')).toBe(0)
    expect(await objects()).toBe(0)
  })

  it('owner adds a file to another user\'s recipe, attributed to the owner; author can remove it', async () => {
    const { author, owner } = await setup()
    const r = await made(author.cookie)
    const res = await sendForm(owner.cookie, 'PUT', `/api/recipes/${r.id}`, body, [png('o.png', 100)])
    expect(res.status).toBe(200)
    const after = await recipeOf(res)
    expect(after.files).toHaveLength(1)
    const f = await one<{ user_id: string }>('SELECT user_id FROM recipe_files WHERE id = ?', after.files[0].id)
    expect(f.user_id).toBe(owner.userId)
    expect((await one<{ s: number }>('SELECT SUM(size) AS s FROM recipe_files WHERE user_id = ?', author.userId)).s).toBeNull()
    expect(await objects()).toBe(1)

    const removed = await send(author.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, removeFileIds: [after.files[0].id] })
    expect(removed.status).toBe(200)
    expect(await count('recipe_files')).toBe(0)
    expect(await objects()).toBe(0)
  })

  it('owner can remove a file the author added, and recipe counts are untouched', async () => {
    const { author, owner } = await setup()
    const r = await recipeOf(await sendForm(author.cookie, 'POST', '/api/recipes', body, [png('a.png')]))
    const res = await send(owner.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, removeFileIds: [r.files[0].id] })
    expect(res.status).toBe(200)
    expect(await count('recipe_files')).toBe(0)
    expect(await objects()).toBe(0)
    expect((await one<{ c: number }>('SELECT COUNT(*) AS c FROM recipes WHERE user_id = ?', owner.userId)).c).toBe(0)
    expect((await one<{ c: number }>('SELECT COUNT(*) AS c FROM recipes WHERE user_id = ?', author.userId)).c).toBe(1)
  })

  it('owner uploads count against the owner\'s storage quota, not the author\'s', async () => {
    const { author, owner } = await setup()
    const r = await made(author.cookie)
    const small = withEnv({ OWNER_EMAIL: OWNER, MAX_USER_STORAGE_BYTES: '150' })
    expect((await sendForm(owner.cookie, 'PUT', `/api/recipes/${r.id}`, body, [png('1.png', 100)], small)).status).toBe(200)
    const over = await sendForm(owner.cookie, 'PUT', `/api/recipes/${r.id}`, body, [png('2.png', 100)], small)
    expect(over.status).toBe(409)
    // The author's own quota is unused, so the author can still add a file of the same size.
    const ok = await sendForm(author.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, removeFileIds: [] }, [png('3.png', 100)], small)
    expect(ok.status).toBe(200)
  })

  it('owner creating a recipe is a normal create counted for the owner', async () => {
    const { owner } = await setup()
    const res = await send(owner.cookie, 'POST', '/api/recipes', body)
    expect(res.status).toBe(201)
    expect((await one<{ c: number }>('SELECT COUNT(*) AS c FROM recipes WHERE user_id = ?', owner.userId)).c).toBe(1)
  })

  it('matches case-insensitively and trimmed', async () => {
    const { author, owner } = await setup()
    const r = await made(author.cookie)
    const e = withEnv({ OWNER_EMAIL: '  Owner@Example.com ' })
    expect((await send(owner.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, title: 'X' }, e)).status).toBe(200)
  })

  it('non-owners get 403 on edit and delete of others\' recipes, and nothing changes', async () => {
    const { author } = await setup()
    const other = await signIn({ sub: 'other', email: 'other@example.com', name: 'Otto Other' })
    const r = await made(author.cookie)
    expect((await send(other.cookie, 'PUT', `/api/recipes/${r.id}`, { ...body, title: 'Hack' })).status).toBe(403)
    expect((await send(other.cookie, 'DELETE', `/api/recipes/${r.id}`)).status).toBe(403)
    expect((await recipeOf(await send(other.cookie, 'GET', `/api/recipes/${r.id}`))).canEdit).toBe(false)
    expect((await one<{ title: string }>('SELECT title FROM recipes WHERE id = ?', r.id)).title).toBe('Pasta bake')
  })

  it('unset or empty OWNER_EMAIL means nobody is owner', async () => {
    const { author, owner } = await setup()
    const r = await made(author.cookie)
    for (const e of [baseEnv, withEnv({ OWNER_EMAIL: '' }), withEnv({ OWNER_EMAIL: '   ' })]) {
      expect((await send(owner.cookie, 'PUT', `/api/recipes/${r.id}`, body, e)).status).toBe(403)
      expect((await send(owner.cookie, 'DELETE', `/api/recipes/${r.id}`, undefined, e)).status).toBe(403)
    }
  })

  it('a user whose email merely contains the owner email is not the owner', async () => {
    const { author } = await setup()
    const r = await made(author.cookie)
    for (const email of ['xowner@example.com', 'owner@example.com.evil.test', 'owner@example.comx']) {
      const u = await signIn({ sub: `s-${email}`, email, name: 'Mallory' })
      expect((await send(u.cookie, 'DELETE', `/api/recipes/${r.id}`)).status).toBe(403)
    }
    expect(await count('recipes')).toBe(1)
  })
})
