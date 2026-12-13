'use client'
import { useEffect, useMemo, useState } from 'react'
import { STATUS_INFO, ProjectListItem, nestProjects } from '@/lib/project-ui'

// Pick the Recipe Projects a recipe belongs to (used in the import review panel and on the recipe page).
// value = the recipe's project_ids. Typing a new name offers to create the project.

interface Props {
  value: string[] | null | undefined
  onChange: (ids: string[]) => void
}

export default function ProjectPicker({ value, onChange }: Props) {
  const ids = Array.isArray(value) ? value : []
  const [projects, setProjects] = useState<ProjectListItem[]>([])
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [creating, setCreating] = useState(false)

  const load = () => fetch('/api/projects').then(r => r.json()).then(d => setProjects(d.projects || [])).catch(() => {})
  useEffect(() => { load() }, [])

  const byId = useMemo(() => new Map(projects.map(p => [p.id, p])), [projects])
  const pathName = (p: ProjectListItem) => {
    const parent = p.parent_id ? byId.get(p.parent_id) : null
    return parent ? parent.name + ' › ' + p.name : p.name
  }

  const toggle = (id: string) => onChange(ids.includes(id) ? ids.filter(x => x !== id) : ids.concat(id))

  const create = async () => {
    const name = text.trim()
    if (!name) return
    setCreating(true)
    try {
      const res = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) })
      const d = await res.json()
      if (d.project) {
        await load()
        if (!ids.includes(d.project.id)) onChange(ids.concat(d.project.id))
        setText('')
      }
    } catch { /* ignore */ }
    setCreating(false)
  }

  const q = text.trim().toLowerCase()
  const rows = nestProjects(projects).filter(({ p }) => !q || pathName(p).toLowerCase().includes(q))
  const exact = projects.some(p => p.name.trim().toLowerCase() === q)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {ids.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {ids.map(id => {
            const p = byId.get(id)
            const name = p ? pathName(p) : 'Project'
            return (
              <span key={id} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, minHeight: 32, padding: '0 4px 0 12px', borderRadius: 16, background: 'var(--accent-bg)', border: '1px solid var(--accent)', color: 'var(--accent)', fontSize: 13, fontWeight: 500 }}>
                🧪 {name}
                <button type="button" onClick={() => toggle(id)} aria-label={'Remove from ' + name}
                  style={{ width: 28, height: 28, border: 'none', background: 'none', color: 'var(--accent)', cursor: 'pointer', fontSize: 14, borderRadius: 14 }}>✕</button>
              </span>
            )
          })}
        </div>
      )}

      <button type="button" onClick={() => setOpen(o => !o)}
        style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, border: '1px dashed var(--border)', background: 'var(--cream)', color: 'var(--muted)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, textAlign: 'left' }}>
        {open ? 'Done' : (ids.length ? '+ Add to another project' : '🧪 Add to a project…')}
      </button>

      {open && (
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden', boxShadow: '0 8px 24px rgba(0,0,0,.08)' }}>
          <input className="input" autoFocus value={text} onChange={e => setText(e.target.value)} placeholder="Find or create a project…"
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (q && !exact) create() } }}
            style={{ border: 'none', borderBottom: '1px solid var(--border)', borderRadius: 0, fontSize: 16 }} />
          <div style={{ maxHeight: 260, overflowY: 'auto' }}>
            {rows.map(({ p, depth }) => {
              const on = ids.includes(p.id)
              const st = STATUS_INFO[p.status] || STATUS_INFO['to-try']
              return (
                <button type="button" key={p.id} onClick={() => toggle(p.id)}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 44, padding: '6px 12px', paddingLeft: 12 + (q ? 0 : depth * 18), border: 'none', borderBottom: '1px solid var(--tag)', background: on ? 'var(--accent-bg)' : 'var(--card)', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' }}>
                  <span style={{ flex: 1, fontSize: 14, color: 'var(--ink)', fontWeight: on ? 600 : 400 }}>{q ? pathName(p) : p.name}</span>
                  <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 7px', borderRadius: 9, background: st.bg, color: st.color }}>{st.label}</span>
                  <span style={{ width: 18, color: 'var(--accent)', fontWeight: 700 }}>{on ? '✓' : ''}</span>
                </button>
              )
            })}
            {q && !exact && (
              <button type="button" onClick={create} disabled={creating}
                style={{ display: 'block', width: '100%', minHeight: 44, padding: '6px 12px', border: 'none', background: 'var(--card)', color: 'var(--accent)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 500, textAlign: 'left' }}>
                {creating ? 'Creating…' : '+ Create project "' + text.trim() + '"'}
              </button>
            )}
            {!q && rows.length === 0 && <div style={{ padding: 12, fontSize: 13, color: 'var(--muted)' }}>No projects yet — type a name to create one.</div>}
          </div>
        </div>
      )}
    </div>
  )
}
