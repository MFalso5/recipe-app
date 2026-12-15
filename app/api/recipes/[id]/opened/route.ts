import { NextRequest, NextResponse } from 'next/server'
import { markOpened } from '@/lib/home'

// Notes that a recipe was opened, for "Recent → Opened" on the home page. The recipe itself is not changed.
export async function POST(_: NextRequest, { params }: { params: { id: string } }) {
  try {
    await markOpened(params.id)
    return NextResponse.json({ ok: true })
  } catch (err: unknown) { return NextResponse.json({ error: err instanceof Error ? err.message : 'Error' }, { status: 500 }) }
}
