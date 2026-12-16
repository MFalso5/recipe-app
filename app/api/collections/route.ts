import { NextRequest, NextResponse } from 'next/server'
import { neon } from '@neondatabase/serverless'

export const dynamic = 'force-dynamic'

// One entry per source. If its recipes disagree on the type, the most common one wins,
// so a source is never listed under both Cookbooks and Websites.
export async function GET() {
  try {
    const sql = neon(process.env.DATABASE_URL!)

    const rows = await sql`
      SELECT
        data->>'source' as name,
        mode() WITHIN GROUP (ORDER BY COALESCE(NULLIF(data->>'source_type', ''), 'other')) as source_type,
        MAX(data->>'cookbook_author') as author,
        MAX(data->>'cookbook_cover_url') as cover_url,
        COUNT(*)::int as recipe_count,
        COUNT(*) FILTER (WHERE (data->>'made') = 'true')::int as made_count,
        array_remove(array_agg(DISTINCT data->>'image_url'), NULL) as image_urls
      FROM recipes
      WHERE data->>'source' IS NOT NULL AND data->>'source' != ''
      GROUP BY data->>'source'
      ORDER BY COUNT(*) DESC
    `

    const collections = rows.map(r => ({
      name: r.name as string,
      source_type: r.source_type as 'cookbook' | 'website' | 'other',
      author: r.author as string | null,
      cover_url: r.cover_url as string | null,
      recipe_count: r.recipe_count as number,
      made_count: r.made_count as number,
      image_urls: ((r.image_urls as string[]) || []).slice(0, 4)
    }))

    return NextResponse.json({ collections })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Error' }, { status: 500 })
  }
}

// Move a source between Cookbooks and Websites. Changes only the type label on its recipes.
export async function PUT(req: NextRequest) {
  try {
    const { name, source_type } = await req.json()
    if (typeof name !== 'string' || !name || !['cookbook', 'website'].includes(source_type)) {
      return NextResponse.json({ error: 'Bad request' }, { status: 400 })
    }
    const sql = neon(process.env.DATABASE_URL!)
    await sql`UPDATE recipes SET data = jsonb_set(data, '{source_type}', to_jsonb(${source_type}::text)) WHERE data->>'source' = ${name}`
    return NextResponse.json({ ok: true })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Error' }, { status: 500 })
  }
}
