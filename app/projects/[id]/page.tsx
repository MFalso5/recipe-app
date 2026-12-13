'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ProjectStatus } from '@/lib/types'
import { STATUS_INFO, STATUS_ORDER, ProjectListItem, nestProjects } from '@/lib/project-ui'

interface ProjectRecipe { id: string, title: string, source: string | null, made: boolean, favorited: boolean, made_count: number }
interface Detail {
  project: ProjectListItem
  parent: ProjectListItem | null
  children: ProjectListItem[]
  recipes: ProjectRecipe[]
}

const label: React.CSSProperties = { fontSize: 11, fontWeight: 600, letterSpacing: .8, textTransform: 'uppercase', color: 'var(--muted)' }
const card: React.CSSProperties = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }

export default function ProjectPage({ params }: { params: { id: string } }) {
  const router = useRouter()
  const [d, setD] = useState<Detail | null>(null)
  const [loading, setLoading] = useState(true)
  const [goal, setGoal] = useState('')
  const [editingName, setEditingName] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [newChild, setNewChild] = useState('')
  const [showChildForm, setShowChildForm] = useState(false)
  const [q, setQ] = useState('')
  const [results, setResults] = useState<{ id: string, title: string, source: string | null }[]>([])
  const [allProjects, setAllProjects] = useState<ProjectListItem[]>([])
  const [message, setMessage] = useState('')
  const searchTimer = useRef<NodeJS.Timeout | null>(null)

  const load = () => fetch('/api/projects/' + params.id).then(r => r.json()).then(data => {
    if (data.project) { setD(data); setGoal(data.project.goal || ''); setNameDraft(data.project.name) }
    setLoading(false)
  }).catch(() => setLoading(false))

  useEffect(() => {
    load()
    fetch('/api/projects').then(r => r.json()).then(x => setAllProjects(x.projects || [])).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id])

  const update = async (body: Record<string, unknown>) => {
    setMessage('')
    const res = await fetch('/api/projects/' + params.id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const x = await res.json()
    if (!res.ok) { setMessage(x.error || 'Could not save'); return }
    await load()
  }

  const addChild = async () => {
    if (!newChild.trim()) return
    await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: newChild, parent_id: params.id }) })
    setNewChild(''); setShowChildForm(false)
    await load()
  }

  const setRecipe = async (recipeId: string, add: boolean) => {
    await fetch('/api/projects/' + params.id + '/recipes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recipe_id: recipeId, add }) })
    await load()
  }

  const search = (text: string) => {
    setQ(text)
    if (searchTimer.current) clearTimeout(searchTimer.current)
    if (text.trim().length < 2) { setResults([]); return }
    searchTimer.current = setTimeout(() => {
      fetch('/api/projects/recipe-search?q=' + encodeURIComponent(text)).then(r => r.json()).then(x => setResults(x.recipes || [])).catch(() => {})
    }, 250)
  }

  const remove = async () => {
    if (!d) return
    if (!window.confirm('Delete the project "' + d.project.name + '"? Its recipes stay in your library.')) return
    const res = await fetch('/api/projects/' + params.id, { method: 'DELETE' })
    const x = await res.json()
    if (!res.ok) { setMessage(x.error || 'Could not delete'); return }
    router.push(d.parent ? '/projects/' + d.parent.id : '/projects')
  }

  if (loading) return <p style={{ padding: 40, color: 'var(--muted)' }}>Loading…</p>
  if (!d) return <div style={{ padding: 40 }}>Project not found. <Link href="/projects">Recipe Projects</Link></div>

  const p = d.project
  const inProject = new Set(d.recipes.map(r => r.id))
  // Where it can be moved: anywhere except itself and the projects inside it
  const blocked = new Set<string>([p.id])
  let grew = true
  while (grew) { grew = false; allProjects.forEach(x => { if (x.parent_id && blocked.has(x.parent_id) && !blocked.has(x.id)) { blocked.add(x.id); grew = true } }) }
  const moveTargets = nestProjects(allProjects).filter(({ p: x }) => !blocked.has(x.id))

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: '0 16px 80px' }}>
      <div style={{ padding: '20px 0 12px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 14 }}>
        <Link href="/projects" className="btn btn-ghost btn-sm">‹ Recipe Projects</Link>
        {d.parent && <Link href={'/projects/' + d.parent.id} style={{ color: 'var(--accent)', textDecoration: 'none' }}>{d.parent.name}</Link>}
      </div>

      {editingName ? (
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <input className="input" autoFocus value={nameDraft} onChange={e => setNameDraft(e.target.value)} style={{ fontSize: 20, flex: 1 }}
            onKeyDown={e => { if (e.key === 'Enter') { update({ name: nameDraft }); setEditingName(false) } }} />
          <button className="btn btn-primary btn-sm" onClick={() => { update({ name: nameDraft }); setEditingName(false) }}>Save</button>
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
          <h1 style={{ fontFamily: 'Playfair Display, serif', fontSize: 28, fontWeight: 700 }}>{p.name}</h1>
          <button onClick={() => setEditingName(true)} style={{ background: 'none', border: 'none', color: 'var(--accent)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, padding: 4 }}>Rename</button>
        </div>
      )}

      <div role="radiogroup" aria-label="Status" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {STATUS_ORDER.map((s: ProjectStatus) => {
          const on = p.status === s
          const st = STATUS_INFO[s]
          return (
            <button key={s} role="radio" aria-checked={on} onClick={() => update({ status: s })} style={{
              minHeight: 36, padding: '0 14px', borderRadius: 18, fontFamily: 'inherit', fontSize: 14, fontWeight: on ? 600 : 500, cursor: 'pointer',
              border: '1.5px solid ' + (on ? st.color : 'var(--border)'), background: on ? st.bg : 'var(--card)', color: on ? st.color : 'var(--muted)'
            }}>{st.label}</button>
          )
        })}
      </div>

      <label style={{ ...label, display: 'block', marginBottom: 6 }} htmlFor="goal">Goal / what you&rsquo;re looking for</label>
      <textarea id="goal" className="input" rows={2} value={goal} onChange={e => setGoal(e.target.value)} onBlur={() => { if (goal !== (p.goal || '')) update({ goal }) }}
        placeholder="e.g. crisp crust, not sweet, moist crumb" style={{ fontSize: 15, marginBottom: 22, resize: 'vertical' }} />

      {message && <div style={{ color: 'var(--red)', fontSize: 14, marginBottom: 12 }}>{message}</div>}

      {/* PROJECTS INSIDE */}
      <section style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
          <h2 style={label}>Projects inside</h2>
          <button onClick={() => setShowChildForm(v => !v)} style={{ background: 'none', border: 'none', color: 'var(--accent)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 500, padding: 4 }}>+ Add a project inside</button>
        </div>
        {showChildForm && (
          <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
            <input className="input" autoFocus value={newChild} onChange={e => setNewChild(e.target.value)} placeholder="e.g. Sugar Cookies" style={{ flex: 1, fontSize: 16 }}
              onKeyDown={e => { if (e.key === 'Enter') addChild() }} />
            <button className="btn btn-primary btn-sm" onClick={addChild} disabled={!newChild.trim()}>Add</button>
          </div>
        )}
        {d.children.length > 0 ? (
          <div style={card}>
            {d.children.map((c, i) => {
              const st = STATUS_INFO[c.status] || STATUS_INFO['to-try']
              return (
                <Link key={c.id} href={'/projects/' + c.id} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, padding: '8px 14px', borderTop: i ? '1px solid var(--tag)' : 'none', color: 'var(--ink)', textDecoration: 'none' }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 15, fontWeight: 500 }}>{c.name}</span>
                    <span style={{ display: 'block', fontSize: 13, color: 'var(--muted)' }}>{c.recipe_count} recipe{c.recipe_count === 1 ? '' : 's'}{c.child_count ? ' · ' + c.child_count + ' projects' : ''}</span>
                  </span>
                  <span style={{ fontSize: 12, fontWeight: 600, padding: '3px 9px', borderRadius: 10, background: st.bg, color: st.color }}>{st.label}</span>
                  <span aria-hidden="true" style={{ color: 'var(--muted)' }}>›</span>
                </Link>
              )
            })}
          </div>
        ) : !showChildForm && <p style={{ fontSize: 13, color: 'var(--muted)' }}>None. Use this for a folder like Christmas Cookies with a project for each cookie.</p>}
      </section>

      {/* RECIPES */}
      <section style={{ marginBottom: 24 }}>
        <h2 style={{ ...label, marginBottom: 8 }}>Recipes in this project ({d.recipes.length})</h2>
        {d.recipes.length > 0 ? (
          <div style={card}>
            {d.recipes.map((r, i) => (
              <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 56, padding: '6px 6px 6px 14px', borderTop: i ? '1px solid var(--tag)' : 'none' }}>
                <Link href={'/recipe/' + r.id} style={{ flex: 1, minWidth: 0, color: 'var(--ink)', textDecoration: 'none' }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 500 }}>{r.favorited ? '♥ ' : ''}{r.title}</span>
                  <span style={{ display: 'block', fontSize: 13, color: 'var(--muted)' }}>{r.source || 'No source'}{r.made_count ? ' · made ' + r.made_count + '×' : r.made ? ' · made' : ''}</span>
                </Link>
                <button onClick={() => setRecipe(r.id, false)} aria-label={'Take ' + r.title + ' out of this project'} title="Take out of this project"
                  style={{ width: 44, height: 44, border: 'none', background: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 18, borderRadius: 8 }}>✕</button>
              </div>
            ))}
          </div>
        ) : <p style={{ fontSize: 13, color: 'var(--muted)' }}>No recipes yet. Add some from your library below — or choose this project while importing.</p>}
      </section>

      {/* ADD FROM LIBRARY */}
      <section style={{ marginBottom: 28 }}>
        <label htmlFor="add-search" style={{ ...label, display: 'block', marginBottom: 8 }}>Add recipes from your library</label>
        <input id="add-search" className="input" value={q} onChange={e => search(e.target.value)} placeholder="Search by recipe name or source…" style={{ fontSize: 16, marginBottom: 8 }} />
        {results.length > 0 && (
          <div style={card}>
            {results.map((r, i) => {
              const added = inProject.has(r.id)
              return (
                <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 52, padding: '6px 8px 6px 14px', borderTop: i ? '1px solid var(--tag)' : 'none' }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 15 }}>{r.title}</span>
                    <span style={{ display: 'block', fontSize: 13, color: 'var(--muted)' }}>{r.source || 'No source'}</span>
                  </span>
                  <button className={added ? 'btn btn-ghost btn-sm' : 'btn btn-primary btn-sm'} onClick={() => setRecipe(r.id, !added)} style={{ minWidth: 76, minHeight: 36 }}>{added ? 'Added ✓' : '+ Add'}</button>
                </div>
              )
            })}
          </div>
        )}
        {q.trim().length >= 2 && results.length === 0 && <p style={{ fontSize: 13, color: 'var(--muted)' }}>No recipes match.</p>}
      </section>

      {/* MOVE / DELETE */}
      <section style={{ borderTop: '1px solid var(--border)', paddingTop: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label htmlFor="move" style={label}>Inside</label>
        <select id="move" className="input" value={p.parent_id || ''} onChange={e => update({ parent_id: e.target.value || null })} style={{ fontSize: 16 }}>
          <option value="">— Nothing (a project of its own) —</option>
          {moveTargets.map(({ p: x, depth }) => <option key={x.id} value={x.id}>{'  '.repeat(depth * 2)}{x.name}</option>)}
        </select>
        <button onClick={remove} className="btn btn-danger btn-sm" style={{ alignSelf: 'flex-start', marginTop: 6 }}>Delete project</button>
      </section>
    </div>
  )
}
