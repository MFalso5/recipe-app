import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { neon } from '@neondatabase/serverless'

// "Ask Claude" — a plain-English question about Michael's own library, e.g. "something with leftover egg whites".
// Claude only PICKS recipes from the library and says why; it never changes or rewrites a recipe.
// To stay fast with ~2,000 recipes, Claude gets one short line per recipe with a number instead of the long id.

export const maxDuration = 60
export const dynamic = 'force-dynamic'

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
const sql = neon(process.env.DATABASE_URL!)

interface Pick { id: string, title: string, source: string | null, page_number: string | null, favorited: boolean, made: boolean, why: string }

export async function POST(req: NextRequest) {
  try {
    const { question } = await req.json()
    const qText = String(question || '').trim().slice(0, 300)
    if (qText.length < 2) return NextResponse.json({ answer: '', picks: [] })

    const rows = await sql`
      SELECT id,
        data->>'title' AS title,
        data->>'source' AS source,
        data->>'page_number' AS page,
        COALESCE(data->>'favorited', 'false') = 'true' AS fav,
        COALESCE(data->>'made', 'false') = 'true' AS made,
        COALESCE(data->'tags', '[]'::jsonb) || COALESCE(data->'dietary_tags', '[]'::jsonb) AS tags,
        jsonb_path_query_array(data, '$.ingredient_groups[*].ingredients[*].name') AS ings,
        data->>'yield' AS yield,
        data->>'time_active' AS time
      FROM recipes
      ORDER BY lower(data->>'title')`

    const clip = (s: unknown, n: number) => String(s || '').replace(/\s+/g, ' ').slice(0, n)
    const lines = rows.map((r: Record<string, unknown>, i: number) => {
      const tags = Array.isArray(r.tags) ? (r.tags as unknown[]).filter(t => typeof t === 'string').join(', ') : ''
      const ings = Array.isArray(r.ings) ? (r.ings as unknown[]).filter(t => typeof t === 'string').map(x => clip(x, 40)).slice(0, 15).join('; ') : ''
      return [i + 1, clip(r.title, 90), clip(r.source, 40), tags, clip(r.time, 30), ings].join(' | ')
    })

    const response = await client.messages.create({
      model: 'claude-sonnet-5-5',
      max_tokens: 6000,
      // @ts-expect-error -- output_config is newer than this SDK's types
      output_config: { effort: 'low' },
      messages: [{
        role: 'user',
        content: `You help Michael find recipes in his own recipe library. Below is every recipe, one per line:
number | title | source | tags | active time | first ingredients (lists may be cut short)

${lines.join('\n')}

Michael asks: "${qText.replace(/"/g, "'")}"

Pick the recipes from this list that best answer him — up to 15, best first. Only use recipes in the list; never invent recipes, amounts or changes. If none fit, pick none and say so.
Reply with ONLY this JSON:
{"answer": "one or two plain sentences", "picks": [{"n": <number>, "why": "short reason, under 15 words"}]}`
      }]
    })

    const raw = response.content.map((b: { type: string, text?: string }) => b.type === 'text' ? (b.text || '') : '').join('')
    const clean = raw.replace(/```json|```/g, '').trim()
    const s = clean.indexOf('{'), e = clean.lastIndexOf('}')
    const parsed = s !== -1 && e > s ? JSON.parse(clean.slice(s, e + 1)) : { answer: '', picks: [] }

    const seen = new Set<number>()
    const picks: Pick[] = (Array.isArray(parsed.picks) ? parsed.picks : [])
      .map((p: { n?: unknown, why?: unknown }) => ({ n: Number(p.n), why: clip(p.why, 140) }))
      .filter((p: { n: number }) => Number.isInteger(p.n) && p.n >= 1 && p.n <= rows.length && !seen.has(p.n) && seen.add(p.n))
      .slice(0, 15)
      .map((p: { n: number, why: string }) => {
        const r = rows[p.n - 1] as Record<string, unknown>
        return { id: String(r.id), title: String(r.title || 'Untitled'), source: (r.source as string) || null, page_number: (r.page as string) || null, favorited: !!r.fav, made: !!r.made, why: p.why }
      })

    return NextResponse.json({ answer: clip(parsed.answer, 400), picks })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: message, answer: '', picks: [] }, { status: 500 })
  }
}
