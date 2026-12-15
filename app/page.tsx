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
        <h1 className="page-title">Recipes</h1>
        {home && <div className="home-count desktop-only">{home.recipe_count.toLocaleString('en-US')} in your library</div>}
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
            {recent.length > 0 ? (
              <div className="home-tiles home-recent">
                {recent.map(r => (
                  <Link key={r.id} href={'/recipe/' + r.id} className="home-tile">
                    <Picture images={[r.image_url, r.cover_url]} name={r.title} label={r.title.trim().charAt(0).toUpperCase()} />
                    <span className="home-tile-text">
                      <span className="home-tile-title">{r.title}</span>
                      {r.source && <span className="home-tile-sub">{r.source}</span>}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="list-group home-empty">{tab === 'opened' ? 'Recipes you open will show up here.' : 'Recipes you import will show up here.'}</div>
            )}
          </section>

          <section>
            <div className="home-section-head">
              <h2>Cookbooks</h2>
              <Link href="/collections" className="home-link">All {home.collection_count.toLocaleString('en-US')} Collections</Link>
            </div>
            {home.cookbooks.length > 0 ? (
              <div className="home-tiles home-books">
                {home.cookbooks.map(c => (
                  <Link key={c.name} href={'/collections?open=' + encodeURIComponent(c.name)} className="home-tile">
                    <Picture images={c.images} name={c.name} label={c.name} />
                    <span className="home-tile-text">
                      <span className="home-tile-title">{c.name}</span>
                      <span className="home-tile-sub">{plural(c.recipe_count, 'recipe')}</span>
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="list-group home-empty">Cookbooks you import from will show up here.</div>
            )}
          </section>

          <section>
            <div className="home-section-head">
              <h2>Recipe Projects</h2>
              <Link href="/projects" className="home-link">All Projects</Link>
            </div>
            <div className="home-cards home-projects">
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
            <div className="home-cards home-menus">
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

        </div>
      )}
    </div>
  )
}

// Shows the first picture that loads. With none, a colored tile with the letter or cookbook name.
const TILE_COLORS = ['#23405F', '#8C2F2B', '#2F5A45', '#6B3F63', '#8A4F16', '#3F4A73']
function Picture({ images, name, label }: { images: (string | null)[], name: string, label: string }) {
  const [broken, setBroken] = useState<string[]>([])
  const src = images.find(u => u && !broken.includes(u))
  if (src) return <img className="home-tile-pic" src={src} alt="" loading="lazy" onError={() => setBroken(b => [...b, src])} />
  const color = TILE_COLORS[Array.from(name).reduce((n, ch) => n + ch.charCodeAt(0), 0) % TILE_COLORS.length]
  return <span className="home-tile-pic home-tile-blank" aria-hidden="true" style={{ background: color, fontSize: label.length > 1 ? 18 : 52 }}>{label}</span>
}

const Plus = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
)
