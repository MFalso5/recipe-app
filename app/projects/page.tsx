'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { STATUS_INFO, ProjectListItem, nestProjects } from '@/lib/project-ui'

// Recipe Projects — its own page, separate from Collections and All Recipes
export default function ProjectsPage() {
  const [projects, setProjects] = useState<ProjectListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [showNew, setShowNew] = useState(false)
  const [name, setName] = useState('')
  const [parentId, setParentId] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const load = () => fetch('/api/projects').then(r => r.json()).then(d => { setProjects(d.projects || []); setLoading(false) }).catch(() => setLoading(false))
  useEffect(() => {
    load()
    // "New Project" on the home page opens the form straight away
    if (new URLSearchParams(window.location.search).get('new')) setShowNew(true)
  }, [])

  const create = async () => {
    if (!name.trim()) return
    setSaving(true); setError('')
    try {
      const res = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, parent_id: parentId || null }) })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Could not create the project')
      setName(''); setParentId(''); setShowNew(false)
      await load()
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Could not create the project') }
    setSaving(false)
  }

  const rows = nestProjects(projects)

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: '0 16px 80px' }}>
      <div style={{ padding: '20px 0 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Link href="/" className="btn btn-ghost btn-sm">‹ Library</Link>
        <button className="btn btn-primary btn-sm" onClick={() => setShowNew(v => !v)}>+ New project</button>
      </div>

      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 700, marginBottom: 4 }}>Recipe Projects</h1>
      <p style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 18, lineHeight: 1.5 }}>Compare versions of a dish until you land on the one. Recipes stay in their collections — a project just gathers them.</p>

      {showNew && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--accent)', borderRadius: 12, padding: 16, marginBottom: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label style={{ fontSize: 11, fontWeight: 600, letterSpacing: .8, textTransform: 'uppercase', color: 'var(--muted)' }}>Project name</label>
          <input className="input" autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Cornbread, Christmas Cookies"
            onKeyDown={e => { if (e.key === 'Enter') create() }} style={{ fontSize: 16 }} />
          <label style={{ fontSize: 11, fontWeight: 600, letterSpacing: .8, textTransform: 'uppercase', color: 'var(--muted)' }}>Put it inside <span style={{ fontWeight: 400, textTransform: 'none' }}>(optional)</span></label>
          <select className="input" value={parentId} onChange={e => setParentId(e.target.value)} style={{ fontSize: 16 }}>
            <option value="">— Nothing (a project of its own) —</option>
            {rows.map(({ p, depth }) => <option key={p.id} value={p.id}>{'  '.repeat(depth * 2)}{p.name}</option>)}
          </select>
          {error && <div style={{ color: 'var(--red)', fontSize: 13 }}>{error}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-primary" onClick={create} disabled={saving || !name.trim()} style={{ flex: 1 }}>{saving ? 'Creating…' : 'Create project'}</button>
            <button className="btn btn-ghost" onClick={() => { setShowNew(false); setError('') }}>Cancel</button>
          </div>
        </div>
      )}

      {loading ? (
        <p style={{ color: 'var(--muted)', padding: 20 }}>Loading…</p>
      ) : rows.length === 0 ? (
        <div style={{ background: 'var(--card)', border: '1px dashed var(--border)', borderRadius: 12, padding: '32px 20px', textAlign: 'center', color: 'var(--muted)', fontSize: 14, lineHeight: 1.6 }}>
          No projects yet. Tap <strong>+ New project</strong> to start one — for example <em>Cornbread</em>, or a folder like <em>Christmas Cookies</em> with a project for each cookie inside it.
        </div>
      ) : (
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
          {rows.map(({ p, depth }, i) => {
            const st = STATUS_INFO[p.status] || STATUS_INFO['to-try']
            const isFolder = p.child_count > 0
            const meta = [p.recipe_count ? p.recipe_count + ' recipe' + (p.recipe_count === 1 ? '' : 's') : null, isFolder ? p.child_count + ' project' + (p.child_count === 1 ? '' : 's') : null].filter(Boolean).join(' · ') || 'Empty'
            return (
              <Link key={p.id} href={'/projects/' + p.id} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 58, padding: '8px 14px', paddingLeft: 14 + depth * 22, borderTop: i ? '1px solid var(--tag)' : 'none', color: 'var(--ink)', textDecoration: 'none' }}>
                <span aria-hidden="true" style={{ fontSize: 18, width: 22, textAlign: 'center' }}>{isFolder ? '📁' : '🧪'}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 500 }}>{p.name}</span>
                  <span style={{ display: 'block', fontSize: 13, color: 'var(--muted)' }}>{meta}</span>
                </span>
                {!isFolder && <span style={{ fontSize: 12, fontWeight: 600, padding: '3px 9px', borderRadius: 10, background: st.bg, color: st.color, whiteSpace: 'nowrap' }}>{st.label}</span>}
                <span aria-hidden="true" style={{ color: 'var(--muted)' }}>›</span>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
