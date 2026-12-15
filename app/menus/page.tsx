'use client'
import * as React from 'react'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Menu } from '@/lib/types'

// Menus — every menu, newest first, plus New Menu
export default function MenusPage() {
  const router = useRouter()
  const [menus, setMenus] = useState<Menu[] | null>(null)

  useEffect(() => {
    fetch('/api/menus').then(r => r.json()).then(d => setMenus(d.menus || [])).catch(() => setMenus([]))
  }, [])

  const createMenu = async () => {
    const name = prompt('Menu name (e.g. Easter 2026):')
    if (!name || !name.trim()) return
    const res = await fetch('/api/menus', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.trim(), courses: [], make_ahead: [] }) })
    const data = await res.json()
    if (data.menu?.id) router.push('/menus/' + data.menu.id)
  }

  const sorted = (menus || []).slice().sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))

  return (
    <div className="page-wrap">
      <div className="page-head">
        <h1 className="page-title">Menus</h1>
      </div>
      {menus === null ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}><div className="spinner" /></div>
      ) : (
        <div className="list-group">
          {sorted.map(m => {
            const courses = (m.courses || []).length
            const sub = [m.occasion, m.date, courses ? courses + (courses === 1 ? ' course' : ' courses') : null].filter(Boolean).join(' · ')
            return (
              <Link key={m.id} href={'/menus/' + m.id} className="list-row">
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="list-row-title">{m.name}</span>
                  {sub && <span className="list-row-sub">{sub}</span>}
                </span>
                <span className="list-row-chev" aria-hidden="true">›</span>
              </Link>
            )
          })}
          <button onClick={createMenu} className="list-row list-row-action">+ New Menu</button>
        </div>
      )}
    </div>
  )
}
