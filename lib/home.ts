import { neon } from '@neondatabase/serverless'
import { dbGetMenus, initCookbooksTable, initDb } from './db'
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
  id: String(r.id), title: String(r.title || 'Untitled'), source: (r.source as string) || null,
  image_url: (r.image_url as string) || null, cover_url: (r.cover_url as string) || null
}))

export async function getHome(): Promise<HomeData> {
  await Promise.all([
    initDb(), initOpens(), initCookbooksTable(),
    sql`CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, data JSONB NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW())`
  ])
  const [counts, review, opened, added, cookbooks, projects, menus] = await Promise.all([
    sql`SELECT COUNT(*)::int AS recipes,
          COUNT(DISTINCT (data->>'source', data->>'source_type')) FILTER (WHERE COALESCE(data->>'source', '') <> '')::int AS collections
        FROM recipes`,
    sql`SELECT COUNT(*)::int AS n FROM drafts WHERE id LIKE 'shared-%'`,
    // Recipe photo, plus its cookbook's cover to fall back on
    sql`SELECT r.id, r.data->>'title' AS title, r.data->>'source' AS source, r.data->>'image_url' AS image_url,
          COALESCE((SELECT c.data->>'cover_url' FROM cookbooks c WHERE c.data->>'name' = r.data->>'source' AND c.data->>'cover_url' <> '' LIMIT 1), r.data->>'cookbook_cover_url') AS cover_url
        FROM recipe_opens o JOIN recipes r ON r.id = o.recipe_id ORDER BY o.opened_at DESC LIMIT 4`,
    sql`SELECT r.id, r.data->>'title' AS title, r.data->>'source' AS source, r.data->>'image_url' AS image_url,
          COALESCE((SELECT c.data->>'cover_url' FROM cookbooks c WHERE c.data->>'name' = r.data->>'source' AND c.data->>'cover_url' <> '' LIMIT 1), r.data->>'cookbook_cover_url') AS cover_url
        FROM recipes r JOIN (SELECT id FROM recipes ORDER BY created_at DESC LIMIT 4) newest ON newest.id = r.id ORDER BY r.created_at DESC`,
    // The cookbooks with the most recipes. Cover, or else a photo of one of its recipes (as on Collections).
    sql`SELECT b.name, b.recipe_count, COALESCE((SELECT c.data->>'cover_url' FROM cookbooks c WHERE c.data->>'name' = b.name AND c.data->>'cover_url' <> '' LIMIT 1), b.recipe_cover) AS cover_url, b.photo
        FROM (SELECT data->>'source' AS name, COUNT(*)::int AS recipe_count,
                MAX(NULLIF(data->>'cookbook_cover_url', '')) AS recipe_cover, MIN(NULLIF(data->>'image_url', '')) AS photo
              FROM recipes WHERE data->>'source_type' = 'cookbook' AND COALESCE(data->>'source', '') <> ''
              GROUP BY data->>'source' ORDER BY COUNT(*) DESC, 1 LIMIT 5) b
        ORDER BY b.recipe_count DESC, b.name`,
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
    cookbooks: cookbooks.map((c: Record<string, unknown>) => ({
      name: String(c.name), recipe_count: Number(c.recipe_count), images: [c.cover_url, c.photo].filter(Boolean) as string[]
    })),
    projects: projects.filter(p => !p.parent_id).sort(newest).slice(0, 5)
      .map(p => ({ id: p.id, name: p.name, status: p.status, recipe_count: p.recipe_count, child_count: p.child_count })),
    menus: menus.slice().sort(newest).slice(0, 5)
      .map(m => ({ id: m.id, name: m.name, course_count: (m.courses || []).length }))
  }
}
