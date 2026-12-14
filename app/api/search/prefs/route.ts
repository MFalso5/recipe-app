import { NextRequest, NextResponse } from 'next/server'
import { neon } from '@neondatabase/serverless'

// Recent and saved searches — stored in the database so phone and desktop share them.
// GET  → { recent: string[], saved: string[] }
// POST { action: 'recent', q } | { action: 'save', q } | { action: 'unsave', q } | { action: 'forget', q } | { action: 'clear-recent' }

export const dynamic = 'force-dynamic'
const sql = neon(process.env.DATABASE_URL!)
const MAX_RECENT = 10
const MAX_SAVED = 20

async function init() {
  await sql`CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, data JSONB NOT NULL, updated_at TIMESTAMPTZ DEFAULT NOW())`
}
async function getList(key: string): Promise<string[]> {
  const rows = await sql`SELECT data FROM app_settings WHERE key = ${key}`
  const d = rows[0]?.data
  return Array.isArray(d) ? d.filter((x: unknown) => typeof x === 'string') : []
}
async function setList(key: string, list: string[]) {
  await sql`INSERT INTO app_settings (key, data, updated_at) VALUES (${key}, ${JSON.stringify(list)}, NOW())
    ON CONFLICT (key) DO UPDATE SET data = ${JSON.stringify(list)}, updated_at = NOW()`
}
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export async function GET() {
  try {
    await init()
    const [recent, saved] = await Promise.all([getList('recent_searches'), getList('saved_searches')])
    return NextResponse.json({ recent, saved })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Error', recent: [], saved: [] }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    await init()
    const body = await req.json()
    const action = String(body.action || '')
    const q = String(body.q || '').trim().slice(0, 120)
    let recent = await getList('recent_searches')
    let saved = await getList('saved_searches')
    if (action === 'recent' && q.length >= 2) {
      recent = [q, ...recent.filter(x => !same(x, q))].slice(0, MAX_RECENT)
      await setList('recent_searches', recent)
    } else if (action === 'forget' && q) {
      recent = recent.filter(x => !same(x, q))
      await setList('recent_searches', recent)
    } else if (action === 'clear-recent') {
      recent = []
      await setList('recent_searches', recent)
    } else if (action === 'save' && q.length >= 2) {
      saved = [...saved.filter(x => !same(x, q)), q].slice(-MAX_SAVED)
      await setList('saved_searches', saved)
    } else if (action === 'unsave' && q) {
      saved = saved.filter(x => !same(x, q))
      await setList('saved_searches', saved)
    }
    return NextResponse.json({ recent, saved })
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Error' }, { status: 500 })
  }
}
