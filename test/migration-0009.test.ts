import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { D1Migration } from '@cloudflare/vitest-pool-workers'
import { baseEnv } from './helpers'

const db = baseEnv.DB
const migrations = (env as unknown as { TEST_MIGRATIONS: D1Migration[] }).TEST_MIGRATIONS
const m0009 = migrations.find((m) => m.name.startsWith('0009'))!

const DROP_ORDER = [
  'recipe_views', 'recipe_occasions', 'recipe_meals', 'recipe_food_types', 'recipe_files', 'favourites', 'recipes',
  'write_rate_limits', 'link_title_rate_limits', 'sessions', 'users',
]
const ORDER_BY: Record<string, string> = {
  users: 'id', sessions: 'id', recipes: 'id', recipe_files: 'id', favourites: 'user_id, recipe_id',
  recipe_meals: 'recipe_id, meal', recipe_food_types: 'recipe_id, food_type', recipe_views: 'user_id, recipe_id',
  write_rate_limits: 'user_id', link_title_rate_limits: 'user_id',
}

const rows = async (sql: string) => (await db.prepare(sql).all<Record<string, unknown>>()).results
const count = async (sql: string) => (await rows(sql))[0].c as number
const dump = async () => {
  const out: Record<string, unknown[]> = {}
  for (const t of Object.keys(ORDER_BY)) out[t] = await rows(`SELECT * FROM ${t} ORDER BY ${ORDER_BY[t]}`)
  return out
}
const schema = async () =>
  rows("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations' ORDER BY name")

describe('migration 0009 (recipe occasions) on seeded data', () => {
  it('is purely additive and the new table behaves like the other tag tables', async () => {
    for (const t of DROP_ORDER) await db.prepare(`DROP TABLE IF EXISTS ${t}`).run()
    for (const m of migrations.filter((x) => x.name < '0009')) for (const q of m.queries) await db.prepare(q).run()

    await db.batch([
      db.prepare("INSERT INTO users (id, google_sub, email, name, created_at, updated_at) VALUES ('u1', 's1', 'a@example.com', 'A', 1, 2)"),
      db.prepare("INSERT INTO recipes (id, user_id, title, time_tag, notes, created_at, updated_at) VALUES ('r1', 'u1', 'Soup', 'Around 1 hr', 'n', 1, 1), ('r2', 'u1', 'Cake', 'Around 1 hr', 'n', 2, 2)"),
      db.prepare("INSERT INTO recipe_meals (recipe_id, meal) VALUES ('r1', 'Dinner'), ('r2', 'Dessert')"),
      db.prepare("INSERT INTO recipe_food_types (recipe_id, food_type) VALUES ('r1', 'Fish')"),
      db.prepare("INSERT INTO favourites (user_id, recipe_id, created_at) VALUES ('u1', 'r1', 5)"),
    ])
    const dataBefore = await dump()
    const schemaBefore = await schema()

    for (const q of m0009.queries) await db.prepare(q).run()

    // Existing data and schema untouched; the only additions are the new table and its index.
    expect(await dump()).toEqual(dataBefore)
    const after = await schema()
    expect(after.filter((o) => !schemaBefore.some((b) => b.name === o.name)).map((o) => o.name))
      .toEqual(['idx_recipe_occasions_occasion', 'recipe_occasions'])
    expect(after.filter((o) => schemaBefore.some((b) => b.name === o.name))).toEqual(schemaBefore)
    expect(await count('SELECT COUNT(*) AS c FROM recipe_occasions')).toBe(0)
    expect(await rows('PRAGMA foreign_key_check')).toEqual([])

    // Same foreign key as the sibling tag tables: cascade from recipes.
    const fks = await rows('PRAGMA foreign_key_list(recipe_occasions)')
    expect(fks.map((f) => `${f.table}:${f.from}:${f.on_delete}`)).toEqual(['recipes:recipe_id:CASCADE'])

    // CHECK list, primary key and FK are enforced by the database itself.
    await db.prepare("INSERT INTO recipe_occasions (recipe_id, occasion) VALUES ('r1', 'Christmas')").run()
    await expect(db.prepare("INSERT INTO recipe_occasions (recipe_id, occasion) VALUES ('r1', 'Christmas')").run()).rejects.toThrow(/constraint/i)
    await expect(db.prepare("INSERT INTO recipe_occasions (recipe_id, occasion) VALUES ('r1', 'Easter')").run()).rejects.toThrow(/constraint/i)
    await expect(db.prepare("INSERT INTO recipe_occasions (recipe_id, occasion) VALUES ('nope', 'Christmas')").run()).rejects.toThrow(/constraint/i)
    await db.prepare("INSERT INTO recipe_occasions (recipe_id, occasion) VALUES ('r2', 'Christmas')").run()

    // Deleting a recipe removes only its occasion rows.
    await db.prepare("DELETE FROM recipes WHERE id = 'r1'").run()
    expect(await count("SELECT COUNT(*) AS c FROM recipe_occasions WHERE recipe_id = 'r1'")).toBe(0)
    expect(await count('SELECT COUNT(*) AS c FROM recipe_occasions')).toBe(1)

    // Deleting a user cascades through recipes to the occasion rows.
    await db.prepare("DELETE FROM users WHERE id = 'u1'").run()
    expect(await count('SELECT COUNT(*) AS c FROM recipe_occasions')).toBe(0)
  })
})
