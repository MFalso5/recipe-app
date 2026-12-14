import { neon } from '@neondatabase/serverless'

// Library search (home page). Runs in the database so the whole library is never sent to the phone.
// - Every word must match somewhere: title, ingredients, source/author, or tags.
// - Accents ignored (creme = crème), plurals handled (cookie = cookies, berry = berries).
// - A word that appears nowhere in the library is treated as a typo and matched by close spelling (pg_trgm).
// - Ranking: title > ingredient > source/tags, then favorites and made recipes.
// - Leave things out: "cookies -nuts" or "cookies without nuts" (checks title + ingredients).
// - Ingredient synonyms for searching only (recipes are never changed): powdered = confectioners' sugar.
// - Cookbook page lookup: "bouchon 45" / "bouchon p. 45".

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
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/’/g, "'").toLowerCase()
}

const toWords = (s: string) => normalize(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)

export function queryWords(q: string): string[] {
  const words = toWords(q)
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

// ── Ingredient synonyms — used for SEARCHING only; recipes are never changed ──
// Typing any name in a group finds recipes that use any of the names.
export const SYNONYMS: string[][] = [
  ['powdered sugar', 'confectioners sugar', 'icing sugar', '10x sugar'],
  ['superfine sugar', 'caster sugar', 'castor sugar'],
  ['granulated sugar', 'white sugar'],
  ['heavy cream', 'heavy whipping cream', 'whipping cream', 'double cream'],
  ['half and half', 'half half'],
  ['scallion', 'green onion', 'spring onion'],
  ['cilantro', 'fresh coriander', 'coriander leaves'],
  ['zucchini', 'courgette'],
  ['eggplant', 'aubergine'],
  ['baking soda', 'bicarbonate of soda', 'bicarb'],
  ['chickpea', 'garbanzo bean', 'garbanzo'],
  ['all purpose flour', 'ap flour', 'plain flour'],
  ['bell pepper', 'capsicum', 'sweet pepper'],
  ['shrimp', 'prawn'],
  ['cornstarch', 'corn starch'],
  ['golden syrup', 'light treacle'],
  ['semisweet chocolate', 'semi sweet chocolate'],
  ['chocolate chip', 'chocolate morsel'],
  ['vanilla extract', 'vanilla essence'],
  ['beet', 'beetroot'],
  ['arugula', 'rocket']
]

// Words that leave out a whole family when excluded: "-nuts", "without dairy"
const EXCLUDE_FAMILIES: { triggers: string[], label: string, terms: string[] }[] = [
  {
    triggers: ['nut', 'nuts', 'tree nut', 'tree nuts'], label: 'nuts',
    terms: ['nut', 'tree nut', 'almond', 'walnut', 'pecan', 'hazelnut', 'pistachio', 'cashew', 'macadamia', 'peanut',
      'pine nut', 'brazil nut', 'chestnut', 'praline', 'marzipan', 'almond paste', 'frangipane', 'nutella', 'gianduja', 'nougat']
  },
  {
    triggers: ['dairy'], label: 'dairy',
    terms: ['milk', 'butter', 'buttermilk', 'cream', 'cheese', 'cream cheese', 'sour cream', 'creme fraiche', 'yogurt', 'yoghurt',
      'mascarpone', 'ricotta', 'ghee', 'whey', 'half and half', 'kefir', 'quark']
  }
]

const SEP = "('s)?[^a-z0-9]+"   // between words of a phrase: space, hyphen, "confectioners' sugar", "confectioner's sugar"
function termAlt(term: string): string {
  const ws = toWords(term)
  return ws.map((w, i) => i === ws.length - 1 ? '(' + wordForms(w).join('|') + ')' : w).join(SEP)
}
function sameWord(a: string, b: string) { return a === b || wordForms(a).includes(b) || wordForms(b).includes(a) }

// A piece of the search: one word, a synonym group ("powdered sugar"), or a page number
interface Unit {
  kind: 'word' | 'phrase' | 'number'
  label: string              // what the person typed
  w: string                  // single word (for typo matching)
  terms: string[]            // names this unit matches (synonyms, or family members for exclusions)
  pgWhole: string
  pgPrefix: string
  jsWhole: RegExp
  jsPrefix: RegExp
  pagePg?: string
  pageJs?: RegExp
}
function makeUnit(kind: Unit['kind'], label: string, terms: string[]): Unit {
  const alts = terms.map(termAlt).join('|')
  return {
    kind, label, w: toWords(label).join(' '), terms,
    pgWhole: '\\m(' + alts + ')\\M', pgPrefix: '\\m(' + alts + ')',
    jsWhole: new RegExp('\\b(' + alts + ')\\b'), jsPrefix: new RegExp('\\b(' + alts + ')')
  }
}

// Find synonym phrases ("powdered sugar") and family words ("nuts") in a list of words
function toUnits(words: string[], forExclude: boolean): Unit[] {
  const groups: { label?: string, terms: string[], triggers: string[] }[] = SYNONYMS.map(g => ({ terms: g, triggers: g }))
  if (forExclude) EXCLUDE_FAMILIES.forEach(f => groups.unshift({ label: f.label, terms: f.terms, triggers: f.triggers }))
  const units: Unit[] = []
  let i = 0
  while (i < words.length) {
    let found: { n: number, unit: Unit } | null = null
    for (const g of groups) {
      for (const t of g.triggers) {
        const tw = toWords(t)
        if (i + tw.length > words.length || (found && found.n >= tw.length)) continue
        const ok = tw.every((x, k) => k === tw.length - 1 ? sameWord(x, words[i + k]) : x === words[i + k])
        if (ok) found = { n: tw.length, unit: makeUnit('phrase', g.label || words.slice(i, i + tw.length).join(' '), g.terms) }
      }
    }
    if (found) { units.push(found.unit); i += found.n; continue }
    const w = words[i]
    i++
    if (STOP_WORDS.has(w) && words.some(x => !STOP_WORDS.has(x))) continue
    if (!forExclude && /^\d{1,4}$/.test(w)) {
      const u = makeUnit('number', w, [w])
      u.pagePg = '(^|[^0-9])' + w + '([^0-9]|$)'
      u.pageJs = new RegExp(u.pagePg)
      units.push(u)
      continue
    }
    if (units.some(u => u.kind !== 'number' && u.w === w)) continue
    units.push(makeUnit('word', w, [w]))
  }
  return units.slice(0, 8)
}

export function parseQuery(q: string): { include: Unit[], exclude: Unit[] } {
  const incl: string[] = []
  const excl: string[] = []
  let without = false
  for (const raw of normalize(q).split(/\s+/).filter(Boolean)) {
    if (raw === 'without' || raw === 'excluding' || raw === 'except') { without = true; continue }
    if (raw.startsWith('-') && raw.length > 1) { excl.push(raw.slice(1)); continue }
    ;(without ? excl : incl).push(raw)
  }
  // "p. 45", "page 45", "pg 45", "p45" → 45
  let words = toWords(incl.join(' '))
  words = words.map(w => w.replace(/^(p|pg|pp)(\d{1,4})$/, '$2'))
  words = words.filter((w, i) => !(['p', 'pg', 'pp', 'page', 'pages'].includes(w) && /^\d/.test(words[i + 1] || '')))
  return { include: toUnits(words, false), exclude: toUnits(toWords(excl.join(' ')), true) }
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
  page_match: boolean    // "bouchon 45" — the recipe is on that page
  why: string[]          // e.g. ["Uses buttermilk", "From Bouchon Bakery"]
  score: number
}

export interface ProjectHit { id: string, name: string, status: string | null, recipe_count: number }

export interface SearchResult {
  query: string
  words: string[]
  total: number
  page_matches: SearchHit[]
  title_matches: SearchHit[]
  other_matches: SearchHit[]
  projects: ProjectHit[]
  corrected: { from: string, to: string }[]   // typo words matched by close spelling
  synonyms: { typed: string, also: string[] }[] // "powdered sugar" also finds confectioners' sugar…
  excluded: { label: string, also: string[] }[] // left out: nuts (almond, walnut, …)
  needs_include: boolean                       // only exclusions typed ("-nuts") — nothing to search for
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

// Title + every ingredient (including recipes inside this recipe) — what "-nuts" checks
const EXCLUDE_TEXT = NORM(
  `COALESCE(data->>'title', '') || ' | ' || jsonb_path_query_array(data, '$.ingredient_groups[*].ingredients[*].name')::text` +
  ` || ' | ' || jsonb_path_query_array(data, '$.sub_recipes[*].ingredient_groups[*].ingredients[*].name')::text`)

export async function searchLibrary(q: string, limit = 100): Promise<SearchResult> {
  const { include: units, exclude } = parseQuery(q)
  const empty: SearchResult = {
    query: q, words: units.map(u => u.label), total: 0, page_matches: [], title_matches: [], other_matches: [], projects: [],
    corrected: [], synonyms: [], excluded: exclude.map(u => ({ label: u.label, also: [] })), needs_include: false, did_you_mean: null
  }
  if (!units.length) return { ...empty, needs_include: exclude.length > 0 }

  const { fuzzy, columns } = await ensureSearchSetup()
  // Recipes with their search text (stored columns, or computed on the fly if setup wasn't possible)
  const SRC = columns ? 'recipes' : `(SELECT recipes.*, ${TITLE_EXPR} AS search_title, ${ALL_EXPR} AS search_all FROM recipes) AS recipes`

  // Step 1 — how each single word matches: whole word, start of a word (still typing), or close spelling (typo)
  const wordIdx = units.map((u, i) => u.kind === 'word' ? i : -1).filter(i => i >= 0)
  const modes = wordIdx.length ? (await sql(
    `SELECT t.i,
       EXISTS (SELECT 1 FROM ${SRC} WHERE search_all ~ t.whole) AS has_whole,
       EXISTS (SELECT 1 FROM ${SRC} WHERE search_all ~ t.prefix) AS has_prefix
     FROM unnest($1::text[], $2::text[]) WITH ORDINALITY AS t(whole, prefix, i)`,
    [wordIdx.map(i => units[i].pgWhole), wordIdx.map(i => units[i].pgPrefix)])) as unknown as { i: number, has_whole: boolean, has_prefix: boolean }[] : []
  const mode = (i: number): 'whole' | 'prefix' | 'typo' => {
    if (units[i].kind !== 'word') return 'whole'
    const m = modes.find(x => Number(x.i) === wordIdx.indexOf(i) + 1)
    return m?.has_whole ? 'whole' : m?.has_prefix ? 'prefix' : 'typo'
  }

  // Step 2 — recipes where every word matches and nothing excluded appears
  const params: unknown[] = []
  const conds: string[] = []
  const titleScore: string[] = []
  units.forEach((u, i) => {
    const m = mode(i)
    if (m === 'typo') {
      if (!fuzzy || u.w.length < 4) { conds.push('false'); return }
      params.push(u.w)
      conds.push(`word_similarity($${params.length}, search_all) >= 0.5`)
    } else if (u.kind === 'number') {
      params.push(u.pgWhole, u.pagePg)
      conds.push(`(search_all ~ $${params.length - 1} OR COALESCE(data->>'page_number', '') ~ $${params.length})`)
    } else {
      params.push(m === 'whole' ? u.pgWhole : u.pgPrefix)
      conds.push(`search_all ~ $${params.length}`)
      titleScore.push(`(search_title ~ $${params.length})::int`)
    }
  })
  exclude.forEach(u => {
    params.push(u.pgWhole)
    conds.push(`NOT (${EXCLUDE_TEXT} ~ $${params.length})`)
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
  const textUnits = units.filter(u => u.kind !== 'number').length
  const hits: SearchHit[] = rows.map(r => {
    const title = r.title || 'Untitled'
    const titleN = normalize(title)
    const sourceN = normalize((r.source || '') + ' ' + (r.author || ''))
    const tags = Array.isArray(r.tags) ? (r.tags as unknown[]).filter(t => typeof t === 'string') as string[] : []
    const ings = Array.isArray(r.ings) ? (r.ings as unknown[]).filter(t => typeof t === 'string') as string[] : []
    let score = 0
    let titleWords = 0
    let pageMatch = false
    const usedIngs: string[] = []
    let fromSource = false
    const usedTags: string[] = []

    units.forEach((u, i) => {
      const whole = u.jsWhole
      const re = { test: (x: string) => whole.test(x) || (mode(i) === 'prefix' && u.jsPrefix.test(x)) }
      if (u.kind === 'number' && u.pageJs && u.pageJs.test(r.page || '')) { score += 12; pageMatch = true; return }
      if (re.test(titleN)) { score += whole.test(titleN) ? 10 : 8; if (u.kind !== 'number') titleWords++; return }
      const ing = ings.find(x => re.test(normalize(x)))
      if (ing) { score += 5; if (!usedIngs.includes(ing)) usedIngs.push(ing); return }
      if (re.test(sourceN)) { score += 4; fromSource = true; return }
      const tag = tags.find(x => re.test(normalize(x)))
      if (tag) { score += 4; if (!usedTags.includes(tag)) usedTags.push(tag); return }
      if (u.kind !== 'word') return
      // Close-spelling match: find the nearest word in this recipe
      score += 3
      const tokens = (titleN + ' ' + ings.map(normalize).join(' ') + ' ' + sourceN + ' ' + tags.map(normalize).join(' '))
        .split(/[^a-z0-9]+/).filter(t => t.length >= 3)
      let best = '', bestSim = 0
      tokens.forEach(t => { const s = similarity(u.w, t); if (s > bestSim) { bestSim = s; best = t } })
      if (best) {
        corrections.set(u.w, best)
        if (titleN.includes(best)) { titleWords++; score += 5 }
        else {
          const ing2 = ings.find(x => normalize(x).includes(best))
          if (ing2 && !usedIngs.includes(ing2)) usedIngs.push(ing2)
          else if (sourceN.includes(best)) fromSource = true
        }
      }
    })
    if (textUnits > 0 && titleWords === textUnits) score += 5
    if (r.fav) score += 3
    if (r.made) score += 2

    const why: string[] = []
    if (pageMatch) why.push('Page ' + r.page)
    if (usedIngs.length) why.push('Uses ' + usedIngs.slice(0, 3).map(i => i.length > 40 ? i.slice(0, 38) + '…' : i).join(', '))
    if (fromSource) why.push('From ' + (r.source || r.author || 'this source'))
    if (usedTags.length) why.push('Tagged ' + usedTags.join(', '))

    return {
      id: r.id, title, source: r.source, page_number: r.page,
      favorited: !!r.fav, made: !!r.made, made_count: Number(r.made_count) || 0,
      title_match: titleWords > 0, page_match: pageMatch, why, score
    }
  })

  hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
  const top = hits.slice(0, limit)

  // Recipe Projects whose name matches every word (page numbers ignored), minus exclusions
  let projects: ProjectHit[] = []
  const projUnits = units.filter(u => u.kind !== 'number')
  if (projUnits.length) {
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
        AND NOT EXISTS (SELECT 1 FROM unnest($3::text[]) AS x(pat) WHERE ${NAME} ~ x.pat)
        ORDER BY lower(p.data->>'name') LIMIT 10`
      projects = ((await sql(projText, [projUnits.map(u => u.w), projUnits.map(u => u.pgPrefix), exclude.map(u => u.pgWhole)])) as unknown as ProjectHit[])
        .map(p => ({ ...p, recipe_count: Number(p.recipe_count) || 0 }))
    } catch {
      projects = [] // projects table may not exist yet
    }
  }

  // Nothing found: suggest the closest spelling for each word that matches nothing
  let didYouMean: string | null = null
  if (!hits.length && !projects.length && fuzzy) {
    try {
      const fixed: string[] = []
      let changed = false
      for (let i = 0; i < units.length; i++) {
        const u = units[i]
        if (u.kind !== 'word' || mode(i) !== 'typo' || u.w.length < 3) { fixed.push(u.label); continue }
        const sug = await sql(
          `SELECT v.w FROM (
             SELECT DISTINCT regexp_split_to_table(search_all, '[^a-z0-9]+') AS w
             FROM ${SRC}
           ) v
           WHERE length(v.w) >= 3 AND left(v.w, 1) = left($1, 1) AND similarity(v.w, $1) >= 0.25
           ORDER BY similarity(v.w, $1) DESC, length(v.w) LIMIT 1`,
          [u.w])
        if (sug.length) { fixed.push(String(sug[0].w)); changed = true } else fixed.push(u.label)
      }
      if (changed) didYouMean = fixed.join(' ') + exclude.map(u => ' -' + u.label).join('')
    } catch {
      didYouMean = null
    }
  }

  const pageMatches = top.filter(h => h.page_match)
  const rest = top.filter(h => !h.page_match)
  return {
    ...empty,
    total: hits.length,
    page_matches: pageMatches,
    title_matches: rest.filter(h => h.title_match),
    other_matches: rest.filter(h => !h.title_match),
    projects,
    corrected: Array.from(corrections.entries()).filter(([a, b]) => a !== b).map(([from, to]) => ({ from, to })),
    synonyms: units.filter(u => u.kind === 'phrase').map(u => ({ typed: u.label, also: u.terms.filter(t => !sameWord(toWords(t).join(' '), u.w) && toWords(t).join(' ') !== u.w) })),
    excluded: exclude.map(u => {
      const fam = EXCLUDE_FAMILIES.find(f => f.label === u.label && u.terms === f.terms)
      return { label: u.label, also: fam ? fam.terms.filter(t => !fam.triggers.some(x => sameWord(toWords(x).join(' '), t))).slice(0, 8) : [] }
    }),
    did_you_mean: didYouMean
  }
}
