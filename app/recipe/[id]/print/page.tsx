'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Recipe, IngredientGroup, StepGroup } from '@/lib/types'

// Print layout used for EVERY recipe (decided Dec 13, 2026):
// title + source, a stat strip, ingredients in ONE column (grouped, with check boxes),
// then the method full width. Long recipes simply continue onto the next page.
// Recipe text is printed exactly as saved — nothing is reworded.
// Recipes linked from the ingredient list (e.g. Bouchon components) print after it, each on a new page.

const STYLES = `
.pr-page { max-width: 7.3in; margin: 0 auto; padding: 32px 20px 64px; background: #fff; color: #111827; font-family: Inter, -apple-system, sans-serif; }
.pr-toolbar { max-width: 7.3in; margin: 0 auto; padding: 16px 20px 0; display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.pr-title { font-family: 'Playfair Display', Georgia, serif; font-size: 32px; font-weight: 700; line-height: 1.15; margin: 0; }
.pr-source { font-size: 14px; color: #374151; margin-top: 4px; }
.pr-head { border-bottom: 2px solid #111827; padding-bottom: 10px; margin-bottom: 14px; }
.pr-stats { display: flex; flex-wrap: wrap; border: 1px solid #9CA3AF; border-radius: 6px; margin-bottom: 14px; }
.pr-stat { flex: 1 1 140px; padding: 7px 12px; border-right: 1px solid #9CA3AF; }
.pr-stat:last-child { border-right: none; }
.pr-stat-label { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; color: #4B5563; }
.pr-stat-value { font-size: 15px; font-weight: 600; margin-top: 1px; }
.pr-box { font-size: 14px; line-height: 1.5; background: #F3F4F6; border-radius: 6px; padding: 8px 12px; margin-bottom: 12px; }
.pr-h2 { font-size: 15px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; margin: 18px 0 8px; break-after: avoid; page-break-after: avoid; }
.pr-group { font-size: 13px; font-weight: 700; color: #374151; border-bottom: 1px solid #D1D5DB; padding-bottom: 3px; margin: 12px 0 7px; break-after: avoid; page-break-after: avoid; }
.pr-ing { display: flex; gap: 10px; font-size: 16px; line-height: 1.4; margin-bottom: 7px; max-width: 5.2in; break-inside: avoid; page-break-inside: avoid; }
.pr-check { width: 14px; height: 14px; border: 1.5px solid #374151; border-radius: 3px; flex-shrink: 0; margin-top: 4px; }
.pr-note { color: #4B5563; font-style: italic; }
.pr-step { display: flex; gap: 12px; font-size: 16px; line-height: 1.55; margin-bottom: 11px; break-inside: avoid; page-break-inside: avoid; }
.pr-num { width: 24px; height: 24px; border-radius: 12px; background: #111827; color: #fff; font-size: 13px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 1px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pr-time { font-weight: 600; white-space: nowrap; }
.pr-list { margin: 0 0 6px 18px; font-size: 15px; line-height: 1.55; }
.pr-list li { margin-bottom: 4px; break-inside: avoid; page-break-inside: avoid; }
.pr-para { font-size: 15px; line-height: 1.55; margin-bottom: 6px; }
.pr-foot { margin-top: 22px; padding-top: 6px; border-top: 1px solid #D1D5DB; font-size: 12px; color: #4B5563; display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.pr-linked { break-before: page; page-break-before: always; padding-top: 8px; }
.pr-kicker { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: #4B5563; margin-bottom: 4px; }
@media screen { .pr-linked { margin-top: 48px; border-top: 3px dashed #CBD5E1; padding-top: 28px; } }
@media print {
  @page { size: letter; margin: 0.6in; }
  .pr-toolbar { display: none !important; }
  .pr-page { max-width: none; padding: 0; }
  body { background: #fff !important; }
}
`

type PrintableRecipe = Partial<Recipe> & { title: string }

function RecipeBody({ r, isLinked, linkedIds }: { r: PrintableRecipe, isLinked?: boolean, linkedIds?: Set<string> }) {
  const stats: { label: string, value: string }[] = []
  if (r.yield) stats.push({ label: 'Yield', value: r.yield })
  if (r.temperature) stats.push({ label: 'Oven', value: r.temperature })
  if (r.time_active) stats.push({ label: 'Time', value: r.time_active })
  const ingredientGroups: IngredientGroup[] = r.ingredient_groups || []
  const stepGroups: StepGroup[] = r.step_groups || []
  let stepCounter = 0
  const sourceLine = [r.source, r.page_number ? 'p. ' + String(r.page_number).replace(/^p\.?\s*/i, '') : null, r.cookbook_author].filter(Boolean).join(' · ')

  return (
    <div className={isLinked ? 'pr-linked' : ''}>
      <div className="pr-head">
        {isLinked && <div className="pr-kicker">Recipe within this recipe</div>}
        <h1 className="pr-title">{r.title}</h1>
        {sourceLine && <div className="pr-source">{sourceLine}</div>}
      </div>

      {stats.length > 0 && (
        <div className="pr-stats">
          {stats.map((s, i) => (
            <div className="pr-stat" key={i}>
              <div className="pr-stat-label">{s.label}</div>
              <div className="pr-stat-value">{s.value}</div>
            </div>
          ))}
        </div>
      )}

      {r.before_you_begin && <div className="pr-box"><strong>Before you begin: </strong>{r.before_you_begin}</div>}
      {r.equipment && <div className="pr-box"><strong>Equipment: </strong>{r.equipment}</div>}

      <h2 className="pr-h2">Ingredients</h2>
      {ingredientGroups.map((g, gi) => (
        <div key={gi}>
          {g.group_name && <div className="pr-group">{g.group_name}</div>}
          {(g.ingredients || []).map((ing, ii) => (
            <div className="pr-ing" key={ii}>
              <span className="pr-check" />
              <span>
                {ing.qty && <strong>{ing.qty} </strong>}
                {ing.name}
                {ing.linked_recipe_id && linkedIds && linkedIds.has(ing.linked_recipe_id) && <span className="pr-note"> — recipe included</span>}
                {ing.note && <span className="pr-note"> — {ing.note}</span>}
              </span>
            </div>
          ))}
        </div>
      ))}

      <h2 className="pr-h2">Method</h2>
      {stepGroups.map((g, gi) => (
        <div key={gi}>
          {g.group_name && <div className="pr-group">{g.group_name}</div>}
          {(g.steps || []).map((s, si) => {
            stepCounter += 1
            return (
              <div className="pr-step" key={si}>
                <span className="pr-num">{stepCounter}</span>
                <span>
                  {s.text}
                  {s.time && <span className="pr-time"> ⏱ {s.time}</span>}
                  {s.note && <span className="pr-note"> — {s.note}</span>}
                </span>
              </div>
            )
          })}
        </div>
      ))}

      {r.variations && r.variations.length > 0 && (
        <>
          <h2 className="pr-h2">Variations</h2>
          {r.variations.map((v, i) => (
            <div key={i} style={{ marginBottom: 10, breakInside: 'avoid' }}>
              <div className="pr-para"><strong>{v.name}</strong>{v.description ? ' — ' + v.description : ''}</div>
              {v.ingredient_changes && <div className="pr-para">{v.ingredient_changes}</div>}
              {v.instruction_changes && <div className="pr-para">{v.instruction_changes}</div>}
            </div>
          ))}
        </>
      )}

      {r.notes && r.notes.length > 0 && (
        <>
          <h2 className="pr-h2">Notes</h2>
          <ul className="pr-list">{r.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
        </>
      )}

      {r.tips && r.tips.length > 0 && (
        <>
          <h2 className="pr-h2">Tips</h2>
          <ul className="pr-list">{r.tips.map((t, i) => <li key={i}>{t}</li>)}</ul>
        </>
      )}

      {r.storage && (
        <>
          <h2 className="pr-h2">Storage</h2>
          <p className="pr-para">{r.storage}</p>
        </>
      )}
    </div>
  )
}

// Linked recipe ids in a recipe's ingredient list, in order, no repeats
function linkedIdsOf(r: Partial<Recipe> | null): string[] {
  const ids: string[] = []
  ;(r?.ingredient_groups || []).forEach(g => (g.ingredients || []).forEach(i => {
    if (i.linked_recipe_id && !ids.includes(i.linked_recipe_id)) ids.push(i.linked_recipe_id)
  }))
  return ids
}

export default function PrintRecipePage({ params }: { params: { id: string } }) {
  const [recipe, setRecipe] = useState<Recipe | null>(null)
  const [linked, setLinked] = useState<Recipe[]>([])
  const [includeLinked, setIncludeLinked] = useState(true)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const getRecipe = (id: string): Promise<Recipe | null> =>
      fetch('/api/recipes/' + id).then(r => r.json()).then(d => d.recipe || null).catch(() => null)

    getRecipe(params.id).then(async main => {
      setRecipe(main)
      setLoading(false)
      if (!main) return
      // Fetch recipes linked from the ingredients — and recipes those link to (2 levels deep)
      const seen = new Set<string>([main.id])
      const found: Recipe[] = []
      let queue = linkedIdsOf(main)
      for (let depth = 0; depth < 2 && queue.length; depth++) {
        const next: string[] = []
        for (const id of queue) {
          if (seen.has(id)) continue
          seen.add(id)
          const sub = await getRecipe(id)
          if (sub) { found.push(sub); next.push(...linkedIdsOf(sub)) }
        }
        queue = next
      }
      setLinked(found)
    })
  }, [params.id])

  // The PDF file name comes from the page title, so use the recipe's name
  useEffect(() => {
    if (recipe && recipe.title) document.title = recipe.title
  }, [recipe])

  if (loading) return <div style={{ padding: 80, textAlign: 'center', color: '#64748B' }}>Loading…</div>
  if (!recipe) return <div style={{ padding: 80, textAlign: 'center' }}>Recipe not found. <Link href="/">Back to Library</Link></div>

  const r = recipe
  // Sub-recipes stored inside this recipe (not saved separately) — print those too, unless already linked
  const linkedTitles = new Set(linked.map(l => (l.title || '').trim().toLowerCase()))
  const embedded = (r.sub_recipes || []).filter(sr => sr && sr.title && !linkedTitles.has(sr.title.trim().toLowerCase()))
  const extraCount = linked.length + embedded.length
  const shownIds = new Set<string>(includeLinked ? linked.map(l => l.id) : [])

  const log = (r.made_log || []).filter(e => e && e.note && e.note.trim())
  const lastNote = log.length ? log[log.length - 1] : null
  const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

  return (
    <div style={{ background: '#fff', minHeight: '100vh' }}>
      <style>{STYLES}</style>

      <div className="pr-toolbar">
        <Link href={'/recipe/' + params.id} className="btn btn-ghost btn-sm">‹ Back to recipe</Link>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          {extraCount > 0 && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, cursor: 'pointer' }}>
              <input type="checkbox" checked={includeLinked} onChange={e => setIncludeLinked(e.target.checked)} style={{ width: 18, height: 18 }} />
              Include {extraCount} linked recipe{extraCount === 1 ? '' : 's'}
            </label>
          )}
          <button className="btn btn-primary btn-sm" onClick={() => window.print()}>🖨 Print or save as PDF</button>
        </div>
      </div>

      <div className="pr-page">
        <RecipeBody r={r} linkedIds={shownIds} />

        <div className="pr-foot">
          <span>Printed from Recipe Collector · {today}</span>
          {lastNote && <span>Your last note ({lastNote.date}): {lastNote.note}</span>}
        </div>

        {includeLinked && linked.map(l => <RecipeBody key={l.id} r={l} isLinked linkedIds={shownIds} />)}
        {includeLinked && embedded.map((sr, i) => (
          <RecipeBody key={'e' + i} isLinked r={{ title: sr.title, description: sr.description || '', ingredient_groups: sr.ingredient_groups, step_groups: sr.step_groups, source: sr.source || r.source }} />
        ))}
      </div>
    </div>
  )
}
