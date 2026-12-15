import { neon } from '@neondatabase/serverless'
import { dbGetMenus, initDb } from './db'
import { dbGetProjects } from './projects'
import { HomeData, RecentRecipe } from './home-types'

const sql = neon(process.env.DATABASE_URL!)

// When each recipe was last opened. Kept apart from the recipes so opening one never rewrites it.
async function initOpens() {
  await sql`CREATE TABLE IF NOT EXISTS recipe_opens (recipe_id TEXT PRIMARY KEY, opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`
}

export async function markOpened(id: string) {
  await initOpens()
  await sql`INSERT INTO recipe_opens (recipe_id, opened_at) SELECT id, NOW() FROM recipes WHERE id = ${id}
    ON CONFLICT (recipe_id) DO UPDATE SET opened_at = NOW()`
}

const toRecent = (rows: Record<string, unknown>[]): RecentRecipe[] => rows.map(r => ({
  id: String(r.id), title: String(r.title || 'Untitled'), source: (r.source as string) || null, at: new Date(r.at as string).toISOString()
}))

export async function getHome(): Promise<HomeData> {
  await Promise.all([
    initDb(), initOpens(),
    sql`CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, data JSONB NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW())`
  ])
  const [counts, review, opened, added, projects, menus] = await Promise.all([
    sql`SELECT COUNT(*)::int AS recipes,
          COUNT(DISTINCT (data->>'source', data->>'source_type')) FILTER (WHERE COALESCE(data->>'source', '') <> '')::int AS collections
        FROM recipes`,
    sql`SELECT COUNT(*)::int AS n FROM drafts WHERE id LIKE 'shared-%'`,
    sql`SELECT r.id, r.data->>'title' AS title, r.data->>'source' AS source, o.opened_at AS at
        FROM recipe_opens o JOIN recipes r ON r.id = o.recipe_id ORDER BY o.opened_at DESC LIMIT 3`,
    sql`SELECT r.id, r.data->>'title' AS title, r.data->>'source' AS source, r.created_at AS at
        FROM recipes r JOIN (SELECT id FROM recipes ORDER BY created_at DESC LIMIT 3) newest ON newest.id = r.id ORDER BY r.created_at DESC`,
    dbGetProjects(),
    dbGetMenus()
  ])
  const newest = (a: { updated_at?: string }, b: { updated_at?: string }) => (b.updated_at || '').localeCompare(a.updated_at || '')
  return {
    recipe_count: Number(counts[0].recipes),
    collection_count: Number(counts[0].collections),
    review_count: Number(review[0].n),
    opened: toRecent(opened),
    added: toRecent(added),
    projects: projects.filter(p => !p.parent_id).sort(newest).slice(0, 4)
      .map(p => ({ id: p.id, name: p.name, status: p.status, recipe_count: p.recipe_count, child_count: p.child_count })),
    menus: menus.slice().sort(newest).slice(0, 3)
      .map(m => ({ id: m.id, name: m.name, course_count: (m.courses || []).length }))
  }
}
