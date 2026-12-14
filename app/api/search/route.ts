import { NextRequest, NextResponse } from 'next/server'
import { searchLibrary } from '@/lib/search'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// GET /api/search?q=bouchon tart — library search for the home page
export async function GET(req: NextRequest) {
  try {
    const q = (req.nextUrl.searchParams.get('q') || '').slice(0, 200)
    const result = await searchLibrary(q)
    return NextResponse.json(result)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
