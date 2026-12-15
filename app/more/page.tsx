'use client'
import * as React from 'react'
import Link from 'next/link'
import { MORE_GROUPS, COMING_SOON } from '@/lib/nav'

// More (iPhone tab) — only what isn't already in the tab bar
export default function MorePage() {
  return (
    <div className="page-wrap">
      <div className="page-head">
        <h1 className="page-title">More</h1>
      </div>
      {MORE_GROUPS.map(g => (
        <section key={g.title} style={{ marginBottom: 24 }}>
          <h2 className="list-group-title">{g.title}</h2>
          <div className="list-group">
            {g.links.map(l => (
              <Link key={l.href} href={l.href} className="list-row">
                <span style={{ flex: 1 }} className="list-row-title">{l.label}</span>
                <span className="list-row-chev" aria-hidden="true">›</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
      <section>
        <h2 className="list-group-title">Coming Soon</h2>
        <div style={{ padding: '12px 16px', borderRadius: 12, background: 'var(--tag)', color: 'var(--muted)', fontSize: 15, lineHeight: 1.5 }}>{COMING_SOON.join(' · ')}</div>
      </section>
    </div>
  )
}
