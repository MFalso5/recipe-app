import Anthropic from '@anthropic-ai/sdk'
import { PARSE_SYSTEM_PROMPT, PARSE_SCHEMA } from '@/lib/parser'

// Shared by /api/parse-url (server downloads the page) and
// /api/share-import (the page arrives from the iPhone Shortcut or desktop button).

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export function extractJSON(raw: string): string {
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start !== -1 && end !== -1 && end > start) return raw.slice(start, end + 1)
  return raw
}

// Extract og:site_name or fall back to hostname
export function extractSiteName(html: string, url: string): string | null {
  const ogMatch = html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:site_name["']/i)
  if (ogMatch?.[1]?.trim()) return ogMatch[1].trim()
  try {
    const host = new URL(url).hostname.replace('www.', '')
    const name = host.split('.')[0]
    return name.charAt(0).toUpperCase() + name.slice(1)
  } catch { return null }
}

// Extract JSON-LD recipe block from HTML if present — passed to Claude as a quantity reference
export function extractJsonLd(html: string): Record<string, unknown> | null {
  const scriptRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  let match
  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const data = JSON.parse(match[1].trim())
      const schemas = Array.isArray(data) ? data : [data]
      // "@type" can be "Recipe" or a list like ["Recipe", "NewsArticle"]
      const isRecipe = (s: Record<string, unknown> | null) => {
        if (!s) return false
        const t = s['@type']
        return t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'))
      }
      for (const schema of schemas) {
        if (isRecipe(schema)) return schema
        if (Array.isArray(schema['@graph'])) {
          const recipe = schema['@graph'].find((s: Record<string, unknown>) => isRecipe(s))
          if (recipe) return recipe
        }
      }
    } catch { /* continue */ }
  }
  return null
}


// The recipe's main photo: JSON-LD "image" first, then the og:image share picture
export function extractHeroImage(html: string, jsonLd: Record<string, unknown> | null, baseUrl: string): string | null {
  const pick = (v: unknown): string | null => {
    if (!v) return null
    if (typeof v === 'string') return v
    if (Array.isArray(v)) {
      for (const x of v) { const p = pick(x); if (p) return p }
      return null
    }
    if (typeof v === 'object') {
      const o = v as Record<string, unknown>
      return pick(o.url) || pick(o.contentUrl)
    }
    return null
  }
  let found = jsonLd ? pick(jsonLd.image) : null
  if (!found) {
    const og = html.match(/<meta[^>]+property=["']og:image(?::url)?["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::url)?["']/i)
    found = og?.[1] || null
  }
  if (!found) return null
  try { return new URL(found.replace(/&amp;/g, '&'), baseUrl).toString() } catch { return null }
}

// Remove tracking parameters from a URL
export function cleanRecipeUrl(url: string): string {
  try {
    const u = new URL(url)
    ;['utm_source','utm_medium','utm_campaign','utm_content','utm_term','fbclid','gclid'].forEach(p => u.searchParams.delete(p))
    return u.toString()
  } catch { return url }
}

export interface ParsedPage {
  recipe: Record<string, unknown>
  images: string[]
  data_source: 'jsonld' | 'claude'
  has_jsonld: boolean
}

// Pick the page text to send to Claude. Long blog posts often put the recipe far below
// a long story, so instead of the first N characters we send the opening plus a large
// window around the "Ingredients" heading that is followed by the most quantities.
export function pickRecipeText(text: string): string {
  const LIMIT = 28000
  if (text.length <= LIMIT) return text
  const re = /ingredients/gi
  let best = -1
  let bestScore = -1
  let m
  while ((m = re.exec(text)) !== null) {
    const after = text.slice(m.index, m.index + 1500)
    const score = (after.match(/\d|[¼½¾⅓⅔⅛]|\b(cups?|tablespoons?|teaspoons?|tbsp|tsp|ounces?|oz|pounds?|lbs?|grams?|g)\b/gi) || []).length
    if (score > bestScore) { bestScore = score; best = m.index }
  }
  if (best === -1) return text.slice(0, LIMIT)
  const start = Math.max(0, best - 2000)
  if (start <= 4000) return text.slice(0, LIMIT)
  return text.slice(0, 4000) + ' … ' + text.slice(start, start + LIMIT - 4000)
}

// Turn a recipe page's HTML into a recipe with Claude
export async function parseRecipePage(cleanUrl: string, html: string): Promise<ParsedPage> {
  // Extract images from page
  const images: string[] = []
  const imgRegex = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi
  let imgMatch
  while ((imgMatch = imgRegex.exec(html)) !== null) {
    const src = imgMatch[1]
    if (src && !src.startsWith('data:') && (src.includes('jpg') || src.includes('jpeg') || src.includes('png') || src.includes('webp')) && src.length > 20) {
      try {
        const fullUrl = src.startsWith('http') ? src : new URL(src, cleanUrl).toString()
        if (!images.includes(fullUrl)) images.push(fullUrl)
      } catch { /* skip */ }
    }
  }

  // Extract site name and any JSON-LD data present on the page
  const siteName = extractSiteName(html, cleanUrl)
  const jsonLd = extractJsonLd(html)

  // Clean page text for Claude
  const cleanHtml = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const pageText = pickRecipeText(cleanHtml)

  // If JSON-LD is present, include it so Claude can use it as a quantity reference
  const jsonLdBlock = jsonLd
    ? `\n\nSTRUCTURED DATA FOUND ON THIS PAGE (JSON-LD):
Use the ingredient strings in recipeIngredient as your authoritative source for ingredient quantities and names — copy them exactly, then apply shorthand formatting rules below. Do not invent or change any quantity.
${JSON.stringify(jsonLd, null, 2)}`
    : ''

  const userMessage = `Extract the complete recipe from this page and return JSON matching the schema below.

SOURCE URL: ${cleanUrl}
SOURCE NAME: ${siteName || 'extract from page if possible'}
${jsonLdBlock}

PAGE TEXT:
${pageText}

SCHEMA:
${PARSE_SCHEMA}

RULES:
- If JSON-LD structured data is provided above, copy ingredient strings from recipeIngredient EXACTLY — never change any quantity or amount
- Apply unit shorthand: cup/cups→C, tablespoon/tablespoons/tbsp→T, teaspoon/teaspoons/tsp→t, ounce/ounces→oz, pound/pounds/lb/lbs→#, gram/grams→g, kilogram/kilograms→kg, milliliter/milliliters→ml, liter/liters→L, quart/quarts/qt→qt, fluid ounce/fl oz→fl oz, pint/pints→pt
- qty = number and unit ONLY. name = everything else including size descriptors and prep notes
- Convert parenthetical descriptors to comma format: "onion (diced)" → "onion, diced". Keep parentheses only for measurement alternatives like "1 C (240g)"
- If you cannot confidently determine qty for an ingredient, set qty to "" and needs_review to true — never guess at a quantity
- Copy all instruction step text VERBATIM — never summarize or reword
- Capture description, notes, storage, tips, and variations from the page
- Set source to "${siteName || 'extract from page'}" and source_type to "website"

Return ONLY valid JSON — no markdown fences, no explanation.`

  const claudeRes = await client.messages.create({
    model: 'claude-sonnet-5-5',
    max_tokens: 8000,
    // @ts-expect-error -- output_config is newer than this SDK's types
    output_config: { effort: 'low' },
    system: PARSE_SYSTEM_PROMPT,
    messages: [{ role: 'user', content: userMessage }]
  })

  const raw = claudeRes.content.map(b => b.type === 'text' ? b.text : '').join('')
  const clean = extractJSON(raw.replace(/```json|```/g, '').trim())
  const recipe = JSON.parse(clean)

  // Always enforce these fields
  recipe.source_url = cleanUrl
  recipe.source_type = 'website'
  if (!recipe.source && siteName) recipe.source = siteName

  // Photo: don't rely on Claude to copy it. Use the page's own recipe photo.
  const hero = extractHeroImage(html, jsonLd, cleanUrl)
  if (!recipe.image_url && hero) recipe.image_url = hero
  if (hero && !images.includes(hero)) images.unshift(hero)


  return {
    recipe,
    images: images.slice(0, 12),
    data_source: jsonLd ? 'jsonld' : 'claude',
    has_jsonld: !!jsonLd
  }
}
