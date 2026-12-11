import { NextRequest, NextResponse } from 'next/server'
import { cleanRecipeUrl, parseRecipePage } from '@/lib/url-import'

export const maxDuration = 60
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  try {
    const { url } = await req.json()
    if (!url) return NextResponse.json({ error: 'No URL provided' }, { status: 400 })

    const cleanUrl = cleanRecipeUrl(url)

    // Fetch the page
    const res = await fetch(cleanUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' },
      signal: AbortSignal.timeout(15000)
    })

    if (!res.ok) return NextResponse.json({ error: 'Failed to fetch URL: ' + res.status }, { status: 400 })

    const html = await res.text()
    return NextResponse.json(await parseRecipePage(cleanUrl, html))

  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Unknown error' }, { status: 500 })
  }
}
