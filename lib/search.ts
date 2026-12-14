import { neon } from '@neondatabase/serverless'

// Library search (home page). Runs in the database so the whole library is never sent to the phone.
// - Every word must match somewhere: title, ingredients, source/author, or tags.
// - Accents ignored (creme = crème), plurals handled (cookie = cookies, berry = berries).
// - A word that appears nowhere in the library is treated as a typo and matched by close spelling (pg_trgm).
// - Ranking: title > ingredient > source/tags, then favorites and made recipes.

const sql = neon(process.env.DATABASE_URL!)

const ACCENTS_FROM = 'àáâãäåāèéêëēìíîïīòóôõöøōùúûüūçñÿý’'
const ACCENTS_TO = 'aaaaaaaeeeeeiiiiiooooooouuuuucnyy\''

const STOP_WORDS = new Set(['a', 'an', 'and', 'the', 'of', 'with', 'for', 'in', 'on', 'to', 'or', 'recipe', 'recipes'])

const sqlStr = (x: string) => "'" + x.replace(/'/g, "''") + "'"
// Lower-case and strip accents, in SQL (must match normalize() below)
const NORM = (expr: string) => `translate(lower(${expr}), ${sqlStr(ACCENTS_FROM)}, ${sqlStr(ACCENTS_TO)})`

const TITLE_EXPR = NORM(`COALESCE(data->>'title', '')`)
const ALL_EXPR = NORM(
  `COALESCE(data->>'title', '') || ' | ' || COALESCE(data->>'source', '') || ' ' || COALESCE(data->>'cookbook_author', '')` +
  ` || ' | ' || COALESCE(data->'tags', '[]'::jsonb)::text || ' ' || COALESCE(data->'dietary_tags', '[]'::jsonb)::text` +
  ` || ' | ' || jsonb_path_query_array(data, '$.ingredient_groups[*].ingredients[*].name')::text`)

// One-time setup (safe to repeat): close-spelling extension, plus two search columns the
// database keeps up to date by itself whenever a recipe is saved, and an index for speed.
// Recipes themselves are never changed. If any step isn't allowed, search still works, just slower.
let setup: Promise<{ fuzzy: boolean, columns: boolean }> | null = null
function ensureSearchSetup() {
  if (!setup) setup = (async () => {
    let fuzzy = false, columns = false
    try { await sql`CREATE EXTENSION IF NOT EXISTS pg_trgm`; fuzzy = true } catch { fuzzy = false }
    try {
      await sql(`ALTER TABLE recipes ADD COLUMN IF NOT EXISTS search_title text GENERATED ALWAYS AS (${TITLE_EXPR}) STORED`)
      await sql(`ALTER TABLE recipes ADD COLUMN IF NOT EXISTS search_all text GENERATED ALWAYS AS (${ALL_EXPR}) STORED`)
      columns = true
      if (fuzzy) await sql(`CREATE INDEX IF NOT EXISTS recipes_search_all_trgm ON recipes USING gin (search_all gin_trgm_ops)`)
    } catch { /* fall back to computing on the fly */ }
    return { fuzzy, columns }
  })().catch(() => { setup = null; return { fuzzy: false, columns: false } })
  return setup
}

export function normalize(s: string): string {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

export function queryWords(q: string): string[] {
  const words = normalize(q).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
  const kept = words.filter(w => !STOP_WORDS.has(w))
  return Array.from(new Set(kept.length ? kept : words)).slice(0, 8)
}

// Singular/plural spellings of a word: berry → berries, tomato → tomatoes, pies → pie
function wordForms(w: string): string[] {
  const forms = new Set([w])
  if (w.length > 3) {
    if (w.endsWith('ies')) forms.add(w.slice(0, -3) + 'y')
    if (w.endsWith('oes') || w.endsWith('ches') || w.endsWith('shes') || w.endsWith('xes')) forms.add(w.slice(0, -2))
    if (w.endsWith('s') && !w.endsWith('ss')) forms.add(w.slice(0, -1))
  }
  if (w.endsWith('y') && w.length > 2 && !/[aeiou]y$/.test(w)) forms.add(w.slice(0, -1) + 'ies')
  if (w.endsWith('o')) forms.add(w + 'es')
  if (!w.endsWith('s')) forms.add(w + 's')
  return Array.from(forms)
}

// Patterns for one word. A word matches whole words ("pie" finds pie/pies, not piece).
// If the whole word appears nowhere in the library (e.g. still typing "buttermi"),
// it matches the start of a word instead; if that fails too, it's treated as a typo.
export function wordPattern(w: string): { pgWhole: string, pgPrefix: string, jsWhole: RegExp, jsPrefix: RegExp } {
  const alts = wordForms(w).join('|')
  return {
    pgWhole: '\\m(' + alts + ')\\M',
    pgPrefix: '\\m(' + alts + ')',
    jsWhole: new RegExp('\\b(' + alts + ')\\b'),
    jsPrefix: new RegExp('\\b(' + alts + ')')
  }
}

function trigrams(s: string): Set<string> {
  const t = new Set<string>()
  const p = '  ' + s + ' '
  for (let i = 0; i < p.length - 2; i++) t.add(p.slice(i, i + 3))
  return t
}
function similarity(a: string, b: string): number {
  const A = trigrams(a), B = trigrams(b)
  let shared = 0
  A.forEach(x => { if (B.has(x)) shared++ })
  return shared / (A.size + B.size - shared)
}

export interface SearchHit {
  id: string
  title: string
  source: string | null
  page_number: string | null
  favorited: boolean
  made: boolean
  made_count: number
  title_match: boolean
  why: string[]          // e.g. ["Uses buttermilk", "From Bouchon Bakery"]
  score: number
}

export interface ProjectHit { id: string, name: string, status: string | null, recipe_count: number }

export interface SearchResult {
  query: string
  words: string[]
  total: number
  title_matches: SearchHit[]
  other_matches: SearchHit[]
  projects: ProjectHit[]
  corrected: { from: string, to: string }[]   // typo words matched by close spelling
  did_you_mean: string | null                  // only when nothing matched
}

interface Row {
  id: string
  title: string | null
  source: string | null
  author: string | null
  tags: unknown
  ings: unknown
  fav: boolean
  made: boolean
  page: string | null
  made_count: number
}


export async function searchLibrary(q: string, limit = 100): Promise<SearchResult> {
  const words = queryWords(q)
  const empty: SearchResult = { query: q, words, total: 0, title_matches: [], other_matches: [], projects: [], corrected: [], did_you_mean: null }
  if (!words.length) return empty

  const { fuzzy, columns } = await ensureSearchSetup()
  const patterns = words.map(w => wordPattern(w))
  const pgWhole = patterns.map(p => p.pgWhole)
  const pgPrefix = patterns.map(p => p.pgPrefix)
  // Recipes with their search text (stored columns, or computed on the fly if setup wasn't possible)
  const SRC = columns ? 'recipes' : `(SELECT recipes.*, ${TITLE_EXPR} AS search_title, ${ALL_EXPR} AS search_all FROM recipes) AS recipes`

  // Step 1 — how each word matches: whole word, start of a word (still typing), or close spelling (typo)
  const modes = (await sql(
    `SELECT t.i,
       EXISTS (SELECT 1 FROM ${SRC} WHERE search_all ~ t.whole) AS has_whole,
       EXISTS (SELECT 1 FROM ${SRC} WHERE search_all ~ t.prefix) AS has_prefix
     FROM unnest($1::text[], $2::text[]) WITH ORDINALITY AS t(whole, prefix, i)`,
    [pgWhole, pgPrefix])) as unknown as { i: number, has_whole: boolean, has_prefix: boolean }[]
  const mode = (i: number) => {
    const m = modes.find(x => Number(x.i) === i + 1)
    return m?.has_whole ? 'whole' : m?.has_prefix ? 'prefix' : 'typo'
  }

  // Step 2 — recipes where every word matches
  const params: unknown[] = []
  const conds: string[] = []
  const titleScore: string[] = []
  words.forEach((w, i) => {
    const m = mode(i)
    if (m === 'typo') {
      if (!fuzzy || w.length < 4) { conds.push('false'); return }
      params.push(w)
      conds.push(`word_similarity($${params.length}, search_all) >= 0.5`)
    } else {
      params.push(m === 'whole' ? pgWhole[i] : pgPrefix[i])
      conds.push(`search_all ~ $${params.length}`)
      titleScore.push(`(search_title ~ $${params.length})::int`)
    }
  })

  const text = `
    SELECT id,
      data->>'title' AS title,
      data->>'source' AS source,
      data->>'cookbook_author' AS author,
      CASE WHEN jsonb_typeof(data->'tags') = 'array' THEN data->'tags' ELSE '[]'::jsonb END ||
      CASE WHEN jsonb_typeof(data->'dietary_tags') = 'array' THEN data->'dietary_tags' ELSE '[]'::jsonb END AS tags,
      jsonb_path_query_array(data, '$.ingredient_groups[*].ingredients[*].name') AS ings,
      COALESCE(data->>'favorited', 'false') = 'true' AS fav,
      COALESCE(data->>'made', 'false') = 'true' AS made,
      data->>'page_number' AS page,
      CASE WHEN jsonb_typeof(data->'made_log') = 'array' THEN jsonb_array_length(data->'made_log') ELSE 0 END AS made_count
    FROM ${SRC}
    WHERE ${conds.join(' AND ')}
    ORDER BY ${titleScore.length ? titleScore.join(' + ') + ' DESC, ' : ''}fav DESC, made DESC, created_at DESC
    LIMIT 400`

  const rows = (await sql(text, params)) as unknown as Row[]

  // Score and explain each match
  const corrections = new Map<string, string>()
  const hits: SearchHit[] = rows.map(r => {
    const title = r.title || 'Untitled'
    const titleN = normalize(title)
    const sourceN = normalize((r.source || '') + ' ' + (r.author || ''))
    const tags = Array.isArray(r.tags) ? (r.tags as unknown[]).filter(t => typeof t === 'string') as string[] : []
    const ings = Array.isArray(r.ings) ? (r.ings as unknown[]).filter(t => typeof t === 'string') as string[] : []
    let score = 0
    let titleWords = 0
    const usedIngs: string[] = []
    let fromSource = false
    const usedTags: string[] = []

    words.forEach((w, i) => {
      const whole = patterns[i].jsWhole
      const re = { test: (x: string) => whole.test(x) || patterns[i].jsPrefix.test(x) }
      if (re.test(titleN)) { score += whole.test(titleN) ? 10 : 8; titleWords++; return }
      const ing = ings.find(x => re.test(normalize(x)))
      if (ing) { score += 5; if (!usedIngs.includes(ing)) usedIngs.push(ing); return }
      if (re.test(sourceN)) { score += 4; fromSource = true; return }
      const tag = tags.find(x => re.test(normalize(x)))
      if (tag) { score += 4; if (!usedTags.includes(tag)) usedTags.push(tag); return }
      // Close-spelling match: find the nearest word in this recipe
      score += 3
      const tokens = (titleN + ' ' + ings.map(normalize).join(' ') + ' ' + sourceN + ' ' + tags.map(normalize).join(' '))
        .split(/[^a-z0-9]+/).filter(t => t.length >= 3)
      let best = '', bestSim = 0
      tokens.forEach(t => { const s = similarity(w, t); if (s > bestSim) { bestSim = s; best = t } })
      if (best) {
        corrections.set(w, best)
        if (titleN.includes(best)) { titleWords++; score += 5 }
        else {
          const ing2 = ings.find(x => normalize(x).includes(best))
          if (ing2 && !usedIngs.includes(ing2)) usedIngs.push(ing2)
          else if (sourceN.includes(best)) fromSource = true
        }
      }
    })
    if (titleWords === words.length) score += 5
    if (r.fav) score += 3
    if (r.made) score += 2

    const why: string[] = []
    if (usedIngs.length) why.push('Uses ' + usedIngs.slice(0, 3).map(i => i.length > 40 ? i.slice(0, 38) + '…' : i).join(', '))
    if (fromSource) why.push('From ' + (r.source || r.author || 'this source'))
    if (usedTags.length) why.push('Tagged ' + usedTags.join(', '))

    return {
      id: r.id, title, source: r.source, page_number: r.page,
      favorited: !!r.fav, made: !!r.made, made_count: Number(r.made_count) || 0,
      title_match: titleWords > 0, why, score
    }
  })

  hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
  const top = hits.slice(0, limit)

  // Recipe Projects whose name matches every word
  let projects: ProjectHit[] = []
  try {
    const NAME = NORM(`COALESCE(p.data->>'name', '') || ' ' || COALESCE(p.data->>'goal', '')`)
    const projText = `
      SELECT p.id, p.data->>'name' AS name, p.data->>'status' AS status,
        (SELECT COUNT(*) FROM recipes r WHERE r.data->'project_ids' @> jsonb_build_array(p.id))::int AS recipe_count
      FROM projects p
      WHERE NOT EXISTS (
        SELECT 1 FROM unnest($1::text[], $2::text[]) AS t(w, pat)
        WHERE NOT (${NAME} ~ t.pat
          ${fuzzy ? `OR (length(t.w) >= 4 AND word_similarity(t.w, ${NAME}) >= 0.5)` : ''})
      )
      ORDER BY lower(p.data->>'name') LIMIT 10`
    projects = ((await sql(projText, [words, pgPrefix])) as unknown as ProjectHit[])
      .map(p => ({ ...p, recipe_count: Number(p.recipe_count) || 0 }))
  } catch {
    projects = [] // projects table may not exist yet
  }

  // Nothing found: suggest the closest spelling for each word that matches nothing
  let didYouMean: string | null = null
  if (!hits.length && !projects.length && fuzzy) {
    try {
      const fixed: string[] = []
      let changed = false
      for (let i = 0; i < words.length; i++) {
        const w = words[i]
        if (mode(i) !== 'typo' || w.length < 3) { fixed.push(w); continue }
        const sug = await sql(
          `SELECT v.w FROM (
             SELECT DISTINCT regexp_split_to_table(search_all, '[^a-z0-9]+') AS w
             FROM ${SRC}
           ) v
           WHERE length(v.w) >= 3 AND left(v.w, 1) = left($1, 1) AND similarity(v.w, $1) >= 0.25
           ORDER BY similarity(v.w, $1) DESC, length(v.w) LIMIT 1`,
          [w])
        if (sug.length) { fixed.push(String(sug[0].w)); changed = true } else fixed.push(w)
      }
      if (changed) didYouMean = fixed.join(' ')
    } catch {
      didYouMean = null
    }
  }

  return {
    query: q,
    words,
    total: hits.length,
    title_matches: top.filter(h => h.title_match),
    other_matches: top.filter(h => !h.title_match),
    projects,
    corrected: Array.from(corrections.entries()).filter(([a, b]) => a !== b).map(([from, to]) => ({ from, to })),
    did_you_mean: didYouMean
  }
}
