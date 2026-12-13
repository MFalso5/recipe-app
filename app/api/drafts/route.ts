import { NextRequest, NextResponse } from 'next/server'
import { neon } from '@neondatabase/serverless'

const sql = neon(process.env.DATABASE_URL!)

export const dynamic = 'force-dynamic'

async function initDraftsTable() {
  await sql`CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, data JSONB NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW())`
}

export async function GET(req: NextRequest) {
  try {
    await initDraftsTable()
    if (req.nextUrl.searchParams.get('count') === 'shared') {
      const rows = await sql`SELECT COUNT(*)::int AS n FROM drafts WHERE id LIKE 'shared-%'`
      return NextResponse.json({ count: rows[0] ? Number(rows[0].n) : 0 })
    }
    const rows = await sql`SELECT data FROM drafts ORDER BY updated_at DESC`
    return NextResponse.json({ drafts: rows.map((r: Record<string, unknown>) => r.data) })
  } catch (err: unknown) { return NextResponse.json({ error: err instanceof Error ? err.message : 'Error' }, { status: 500 }) }
}

export async function POST(req: NextRequest) {
  try {
    await initDraftsTable()
    const { sessionId, items } = await req.json()
    await sql`INSERT INTO drafts (id, data, updated_at) VALUES (${sessionId}, ${JSON.stringify({ sessionId, items })}, NOW()) ON CONFLICT (id) DO UPDATE SET data = ${JSON.stringify({ sessionId, items })}, updated_at = NOW()`
    return NextResponse.json({ ok: true })
  } catch (err: unknown) { return NextResponse.json({ error: err instanceof Error ? err.message : 'Error' }, { status: 500 }) }
}

export async function DELETE(req: NextRequest) {
  try {
    await initDraftsTable()
    const { sessionId } = await req.json()
    await sql`DELETE FROM drafts WHERE id = ${sessionId}`
    return NextResponse.json({ ok: true })
  } catch (err: unknown) { return NextResponse.json({ error: err instanceof Error ? err.message : 'Error' }, { status: 500 }) }
}
