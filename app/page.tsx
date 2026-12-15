'use client'
import * as React from 'react'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import LibrarySearch from '@/components/LibrarySearch'
import { HomeData } from '@/lib/home-types'
import { STATUS_INFO } from '@/lib/project-ui'
import { promptNewMenu } from '@/lib/new-menu'

type RecentTab = 'opened' | 'added'

// Last copy shown straight away when coming back to the home page, while a fresh one loads
let lastHome: HomeData | null = null

const plural = (n: number, word: string) => n.toLocaleString('en-US') + ' ' + word + (n === 1 ? '' : 's')

function dayLabel(iso: string): string {
  const d = new Date(iso), now = new Date()
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((start(now) - start(d)) / 86400000)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) })
}

export default function Home() {
  const router = useRouter()
  const [home, setHome] = useState<HomeData | null>(null)
  const [failed, setFailed] = useState(false)
  const [tab, setTab] = useState<RecentTab>('opened')
  const [searching, setSearching] = useState(false)

  const load = useCallback(async () => {
    setFailed(false)
    try {
      const res = await fetch('/api/home')
      if (!res.ok) throw new Error()
      lastHome = await res.json()
      setHome(lastHome)
    } catch { setFailed(true) }
  }, [])

  useEffect(() => {
    if (lastHome) setHome(lastHome)
    try { if (localStorage.getItem('home_recent_tab') === 'added') setTab('added') } catch { /* ignore */ }
    load()
  }, [load])

  const chooseTab = (t: RecentTab) => {
    setTab(t)
    try { localStorage.setItem('home_recent_tab', t) } catch { /* ignore */ }
  }

  const newMenu = async () => {
    const id = await promptNewMenu()
    if (id) router.push('/menus/' + id)
  }

  const recent = home ? home[tab] : []

  return (
    <div className="page-wrap home">
      <div className="home-head">
        <h1 className="page-title phone-only">Recipes</h1>
        <div className="home-count desktop-only">{home ? plural(home.recipe_count, 'Recipe') : ' '}</div>
        {home && home.review_count > 0 && (
          <Link href="/import/batch" className="home-pill desktop-only"><span className="home-dot" />{plural(home.review_count, 'recipe')} to review</Link>
        )}
        <Link href="/import" className="phone-only home-import" aria-label="Import a recipe">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </Link>
      </div>

      <LibrarySearch onActiveChange={setSearching} />

      {!searching && !home && !failed && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}><div className="spinner" /></div>
      )}
      {!searching && !home && failed && (
        <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--muted)', fontSize: 15 }}>
          <p style={{ marginBottom: 12 }}>Your home page could not be loaded.</p>
          <button className="btn btn-ghost" onClick={load}>Try Again</button>
        </div>
      )}

      {!searching && home && (
        <div className="home-sections">
          {home.review_count > 0 && (
            <Link href="/import/batch" className="home-review phone-only">
              <span className="home-review-n">{home.review_count}</span>
              <span style={{ flex: 1 }}>{home.review_count === 1 ? 'Recipe' : 'Recipes'} to review</span>
              <span className="home-link">Review</span>
            </Link>
          )}

          <section>
            <div className="home-section-head">
              <h2>Recent</h2>
              <div className="home-seg" role="group" aria-label="Recent recipes to show">
                {(['opened', 'added'] as RecentTab[]).map(t => (
                  <button key={t} aria-pressed={tab === t} onClick={() => chooseTab(t)}>{t === 'opened' ? 'Opened' : 'Added'}</button>
                ))}
              </div>
            </div>
            <div className="list-group">
              {recent.map(r => (
                <Link key={r.id} href={'/recipe/' + r.id} className="home-row">
                  <span className="home-row-text">
                    <span className="home-row-title">{r.title}</span>
                    <span className="home-row-sub">{r.source}<span className="home-when">{r.source ? ' · ' : ''}{tab} {dayLabel(r.at)}</span></span>
                  </span>
                  <Chevron />
                </Link>
              ))}
              {recent.length === 0 && (
                <div className="home-empty">{tab === 'opened' ? 'Recipes you open will show up here.' : 'Recipes you import will show up here.'}</div>
              )}
            </div>
          </section>

          <section>
            <div className="home-section-head">
              <h2>Recipe Projects</h2>
              <Link href="/projects" className="home-link">All Projects</Link>
            </div>
            <div className="list-group">
              {home.projects.map(p => {
                const st = STATUS_INFO[p.status] || STATUS_INFO['to-try']
                return (
                  <Link key={p.id} href={'/projects/' + p.id} className="home-row">
                    <span className="home-row-text">
                      <span className="home-row-title">{p.name}</span>
                      <span className="home-row-sub">{p.child_count ? plural(p.child_count, 'project') : plural(p.recipe_count, 'recipe')}</span>
                    </span>
                    <span className="home-status" style={{ background: st.bg, color: st.color }}>{st.label}</span>
                  </Link>
                )
              })}
              <Link href="/projects?new=1" className="home-row home-new"><Plus />New Project</Link>
            </div>
          </section>

          <section>
            <div className="home-section-head">
              <h2>Menus</h2>
              <Link href="/menus" className="home-link">All Menus</Link>
            </div>
            <div className="home-menus">
              {home.menus.map(m => (
                <Link key={m.id} href={'/menus/' + m.id} className="home-row">
                  <span className="home-row-text">
                    <span className="home-row-title">{m.name}</span>
                    <span className="home-row-sub">{plural(m.course_count, 'course')}</span>
                  </span>
                </Link>
              ))}
              <button onClick={newMenu} className="home-row home-new"><Plus />New Menu</button>
            </div>
          </section>

          <Link href="/collections" className="home-browse">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></svg>
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 600 }}>Browse Collections</span>
              <span style={{ display: 'block', fontSize: 14, color: 'var(--muted)' }}>{home.collection_count.toLocaleString('en-US')} cookbooks, sites and blogs</span>
            </span>
            <Chevron />
          </Link>
        </div>
      )}
    </div>
  )
}

const Chevron = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#C7C7CC" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true" style={{ flexShrink: 0 }}><path d="M9 6l6 6-6 6" /></svg>
)
const Plus = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
)
