import { NextRequest, NextResponse } from 'next/server'
import { neon } from '@neondatabase/serverless'
import { cleanRecipeUrl, parseRecipePage } from '@/lib/url-import'

// Inbox for recipes sent from the iPhone Shortcut or the desktop Chrome button.
// The sender downloads the page itself (so sites that block Vercel still work)
// and posts { url, html } here with the private IMPORT_KEY. The parsed recipe is
// saved as a draft whose sessionId starts with "shared-" for review in the app.
//
// This path is public in middleware.ts; IMPORT_KEY is the only thing protecting it.

export const maxDuration = 60
export const dynamic = 'force-dynamic'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Import-Key, X-Recipe-Url'
}

function reply(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: CORS })
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS })
}

export async function POST(req: NextRequest) {
  try {
    const expected = process.env.IMPORT_KEY
    if (!expected) return reply({ ok: false, message: 'Recipe Collector: IMPORT_KEY is not set up in Vercel yet.' }, 500)

    // Accept JSON (Chrome button) or a form upload (iPhone Shortcut sends the page as a file)
    let body: Record<string, unknown> = {}
    let html = ''
    const contentType = req.headers.get('content-type') || ''
    if (contentType.includes('multipart/form-data') || contentType.includes('application/x-www-form-urlencoded')) {
      const form = await req.formData()
      const sentHtml = form.get('html')
      html = typeof sentHtml === 'string' ? sentHtml : (sentHtml ? await sentHtml.text() : '')
      body = { key: form.get('key'), url: form.get('url') }
    } else if (contentType.includes('application/json')) {
      body = await req.json().catch(() => ({}))
      html = typeof body.html === 'string' ? body.html : ''
    } else {
      // Raw page as the whole body (iPhone Shortcut "Request Body: File"); link comes in a header
      html = await req.text().catch(() => '')
      body = { url: req.headers.get('x-recipe-url') || '' }
    }
    const key = req.headers.get('x-import-key') || body.key
    if (key !== expected) return reply({ ok: false, message: 'Recipe Collector: wrong import key.' }, 401)

    const url = typeof body.url === 'string' ? body.url.trim() : ''
    if (!url) return reply({ ok: false, message: 'Recipe Collector: no page link was sent.' }, 400)
    const cleanUrl = cleanRecipeUrl(url)

    if (html.length < 500) {
      // Nothing usable was sent: try downloading it here (works for sites that don't block servers)
      const res = await fetch(cleanUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' },
        signal: AbortSignal.timeout(15000)
      })
      if (!res.ok) return reply({ ok: false, message: 'Recipe Collector: that site blocked the download (' + res.status + '). Try opening it in Safari and sharing from there.' }, 400)
      html = await res.text()
    }

    const parsed = await parseRecipePage(cleanUrl, html)
    const dr = parsed.recipe
    const heroUrl = (dr.image_url as string) || parsed.images[0] || null
    const now = new Date().toISOString()
    const recipe = Object.assign({}, dr, {
      image_url: heroUrl,
      source_type: 'website',
      id: crypto.randomUUID(),
      made: false,
      made_log: [],
      gallery_urls: parsed.images.filter(u => u !== heroUrl).slice(0, 8),
      dietary_tags: (dr.dietary_tags as string[]) || [],
      collections: [],
      tags: (dr.tags as string[]) || [],
      share_token: null,
      favorited: false,
      data_source: parsed.data_source,
      created_at: now,
      updated_at: now
    })

    const sql = neon(process.env.DATABASE_URL!)
    await sql`CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, data JSONB NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW())`
    const sessionId = 'shared-' + Date.now()
    const data = { sessionId, shared: true, items: [{ id: recipe.id, recipe, cookbookTitle: '' }] }
    await sql`INSERT INTO drafts (id, data, updated_at) VALUES (${sessionId}, ${JSON.stringify(data)}, NOW())`

    const title = (dr.title as string) || 'Recipe'
    return reply({ ok: true, title, message: 'Saved "' + title + '" to Recipe Collector. Open the app to review it.' })

  } catch (err: unknown) {
    return reply({ ok: false, message: 'Recipe Collector: ' + (err instanceof Error ? err.message : 'something went wrong') }, 500)
  }
}
