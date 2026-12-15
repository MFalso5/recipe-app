'use client'
import * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { MAIN_NAV, MORE_GROUPS, COMING_SOON, activeNav, hideNav } from '@/lib/nav'

// App bar: a top bar on desktop, a tab bar at the bottom on iPhone (CSS decides which shows).
export default function AppNav() {
  const pathname = usePathname() || '/'
  const [moreOpen, setMoreOpen] = useState(false)
  const moreRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setMoreOpen(false) }, [pathname])
  useEffect(() => {
    if (!moreOpen) return
    const close = (e: MouseEvent) => { if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [moreOpen])

  if (hideNav(pathname)) return null
  const active = activeNav(pathname)

  return (
    <>
      {/* DESKTOP TOP BAR */}
      <header className="appnav-top no-print">
        <div className="appnav-top-inner">
          <Link href="/" className="appnav-brand">Recipe Collector</Link>
          <nav className="appnav-links" aria-label="Main">
            {MAIN_NAV.map(l => (
              <Link key={l.href} href={l.href} className={'appnav-link' + (active === l.href ? ' active' : '')}>{l.label}</Link>
            ))}
          </nav>
          <div className="appnav-actions">
            <Link href="/import" className="appnav-import">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              Import
            </Link>
            <div ref={moreRef} style={{ position: 'relative' }}>
              <button className="appnav-more" aria-label="More" aria-expanded={moreOpen} onClick={() => setMoreOpen(o => !o)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></svg>
              </button>
              {moreOpen && (
                <div className="appnav-menu" role="menu">
                  {MORE_GROUPS.map(g => (
                    <div key={g.title} className="appnav-menu-group">
                      <div className="appnav-menu-title">{g.title}</div>
                      {g.links.map(l => <Link key={l.href} href={l.href} className="appnav-menu-item" role="menuitem">{l.label}</Link>)}
                    </div>
                  ))}
                  <div className="appnav-menu-group">
                    <div className="appnav-menu-title">Coming Soon</div>
                    <div className="appnav-menu-soon">{COMING_SOON.join(' · ')}</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* IPHONE TAB BAR */}
      <nav className="appnav-tabs no-print" aria-label="Main">
        {MAIN_NAV.map(l => (
          <Link key={l.href} href={l.href} className={'appnav-tab' + (active === l.href ? ' active' : '')}>
            <TabIcon href={l.href} />
            <span>{l.label}</span>
          </Link>
        ))}
        <Link href="/more" className={'appnav-tab' + (active === '/more' ? ' active' : '')}>
          <TabIcon href="/more" />
          <span>More</span>
        </Link>
      </nav>
    </>
  )
}

function TabIcon({ href }: { href: string }) {
  const p = { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
  if (href === '/') return <svg {...p}><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M5 17a3 3 0 0 1 3-3h11" /></svg>
  if (href === '/collections') return <svg {...p}><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></svg>
  if (href === '/projects') return <svg {...p}><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3" /></svg>
  if (href === '/menus') return <svg {...p}><path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 0-3 2-3 5v5h3v8" /></svg>
  return <svg {...p}><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></svg>
}
