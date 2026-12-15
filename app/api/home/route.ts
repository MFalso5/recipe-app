import { NextResponse } from 'next/server'
import { getHome } from '@/lib/home'

export const dynamic = 'force-dynamic'

// Everything the home page shows, in one small request (never the full recipes)
export async function GET() {
  try { return NextResponse.json(await getHome()) }
  catch (err: unknown) { return NextResponse.json({ error: err instanceof Error ? err.message : 'Error' }, { status: 500 }) }
}
