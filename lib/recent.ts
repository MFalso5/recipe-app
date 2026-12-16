import { neon } from '@neondatabase/serverless'
import { initCookbooksTable, initDb } from './db'
import { AddedRecipe } from './home-types'

const sql = neon(process.env.DATABASE_URL!)

// Newest recipes first, by when they were saved to the library — whatever kind of import they came from
export async function getRecentlyAdded(limit: number, offset: number): Promise<{ recipes: AddedRecipe[], more: boolean }> {
  await Promise.all([initDb(), initCookbooksTable()])
  const rows = await sql`
    SELECT r.id, r.created_at, r.data->>'title' AS title, r.data->>'source' AS source, r.data->>'image_url' AS image_url, r.data->'tags' AS tags,
      COALESCE((SELECT c.data->>'cover_url' FROM cookbooks c WHERE c.data->>'name' = r.data->>'source' AND c.data->>'cover_url' <> '' LIMIT 1), r.data->>'cookbook_cover_url') AS cover_url
    FROM recipes r JOIN (SELECT id FROM recipes ORDER BY created_at DESC, id LIMIT ${limit + 1} OFFSET ${offset}) newest ON newest.id = r.id
    ORDER BY r.created_at DESC, r.id`
  return {
    more: rows.length > limit,
    recipes: rows.slice(0, limit).map((r: Record<string, unknown>) => ({
      id: String(r.id), title: String(r.title || 'Untitled'), source: (r.source as string) || null,
      image_url: (r.image_url as string) || null, cover_url: (r.cover_url as string) || null,
      tags: Array.isArray(r.tags) ? r.tags as string[] : [], added_at: new Date(r.created_at as string).toISOString()
    }))
  }
}
