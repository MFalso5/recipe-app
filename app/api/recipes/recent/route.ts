import { NextRequest, NextResponse } from 'next/server'
import { getRecentlyAdded } from '@/lib/recent'

export const dynamic = 'force-dynamic'

// A page of the newest recipes (never the full recipes): ?offset=50
export async function GET(req: NextRequest) {
  try {
    const offset = Math.max(0, parseInt(req.nextUrl.searchParams.get('offset') || '0') || 0)
    return NextResponse.json(await getRecentlyAdded(50, offset))
  } catch (err: unknown) { return NextResponse.json({ error: err instanceof Error ? err.message : 'Error' }, { status: 500 }) }
}
