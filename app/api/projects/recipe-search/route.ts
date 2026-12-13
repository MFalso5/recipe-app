import { NextRequest, NextResponse } from 'next/server'
import { dbSearchRecipeTitles } from '@/lib/projects'

export const dynamic = 'force-dynamic'

// Find library recipes by title or source, for adding them to a project
export async function GET(req: NextRequest) {
  try {
    const q = (req.nextUrl.searchParams.get('q') || '').trim()
    if (q.length < 2) return NextResponse.json({ recipes: [] })
    return NextResponse.json({ recipes: await dbSearchRecipeTitles(q) })
  } catch (err: unknown) { return NextResponse.json({ error: err instanceof Error ? err.message : 'Error' }, { status: 500 }) }
}
