'use client'
import * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { STATUS_INFO } from '@/lib/project-ui'
import { ProjectStatus } from '@/lib/types'

// Big search bar for the home page. Searches the whole library on the server as you type.
// The search is kept in the page address (/?q=pie) so Back / swipe-back returns to the same results.

interface SearchHit {
  id: string
  title: string
  source: string | null
  page_number: string | null
  page_match?: boolean
  favorited: boolean
  made: boolean
  made_count: number
  why: string[]
}
interface ProjectHit { id: string, name: string, status: string | null, recipe_count: number }
interface SearchResult {
  query: string
  total: number
  page_matches: SearchHit[]
  title_matches: SearchHit[]
  other_matches: SearchHit[]
  projects: ProjectHit[]
  corrected: { from: string, to: string }[]
  synonyms: { typed: string, also: string[] }[]
  excluded: { label: string, also: string[] }[]
  needs_include: boolean
  did_you_mean: string | null
  error?: string
}

const SHOW_FIRST = 30
const scrollKey = (q: string) => 'rc-search-scroll:' + q

export default function LibrarySearch({ onActiveChange }: { onActiveChange?: (active: boolean) => void }) {
  const [q, setQ] = useState('')
  const [result, setResult] = useState<SearchResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [showAll, setShowAll] = useState<{ title: boolean, other: boolean }>({ title: false, other: false })
  const reqId = useRef(0)
  const restored = useRef(false)
  const active = q.trim().length >= 2

  // Start from the address bar (?q=) — e.g. after pressing Back from a recipe
  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get('q') || ''
    if (initial) setQ(initial)
  }, [])

  useEffect(() => { onActiveChange?.(active) }, [active, onActiveChange])

  // Search as you type (short pause so it doesn't search on every letter)
  useEffect(() => {
    const term = q.trim()
    const url = term ? '/?q=' + encodeURIComponent(term) : '/'
    if (window.location.pathname + window.location.search !== url) window.history.replaceState(window.history.state, '', url)
    if (term.length < 2) { setResult(null); setLoading(false); return }
    const id = ++reqId.current
    setLoading(true)
    const t = setTimeout(async () => {
      try {
        const res = await fetch('/api/search?q=' + encodeURIComponent(term))
        const data: SearchResult = await res.json()
        if (id !== reqId.current) return
        setResult(res.ok ? data : { ...data, error: data.error || 'Search failed' })
        setShowAll({ title: false, other: false })
      } catch {
        if (id === reqId.current) setResult({ query: term, total: 0, page_matches: [], title_matches: [], other_matches: [], projects: [], corrected: [], synonyms: [], excluded: [], needs_include: false, did_you_mean: null, error: 'Search failed — check your connection.' })
      } finally {
        if (id === reqId.current) setLoading(false)
      }
    }, 250)
    return () => clearTimeout(t)
  }, [q])

  // Remember the scroll position for these results, and go back to it after returning from a recipe
  useEffect(() => {
    if (!result || restored.current) return
    restored.current = true
    const saved = sessionStorage.getItem(scrollKey(result.query))
    if (saved) requestAnimationFrame(() => window.scrollTo(0, parseInt(saved) || 0))
  }, [result])
  useEffect(() => {
    if (!active) return
    let pending = false
    const onScroll = () => {
      if (pending) return
      pending = true
      setTimeout(() => { pending = false; try { sessionStorage.setItem(scrollKey(q.trim()), String(window.scrollY)) } catch { /* ignore */ } }, 200)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [active, q])

  const clear = () => { setQ(''); setResult(null) }

  const shown = result
  const nothing = shown && !shown.error && !shown.needs_include && shown.total === 0 && shown.projects.length === 0

  return (
    <div style={{ marginBottom: active ? 8 : 28 }}>
      <div style={{ position: 'relative' }}>
        <span style={{ position: 'absolute', left: 18, top: '50%', transform: 'translateY(-50%)', fontSize: 20, opacity: .45, pointerEvents: 'none' }}>🔍</span>
        <input
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
          className="input library-search-input"
          placeholder="Search your recipes"
          value={q}
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => { if (e.key === 'Escape') clear(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
          style={{ paddingLeft: 52, paddingRight: q ? 48 : 18, height: 58, fontSize: 18, borderRadius: 16, border: '1px solid var(--border)', boxShadow: '0 1px 6px rgba(15,23,42,.06)' }}
        />
        {q && (
          <button onClick={clear} aria-label="Clear search" style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', width: 30, height: 30, borderRadius: '50%', border: 'none', background: 'var(--tag)', color: 'var(--muted)', cursor: 'pointer', fontSize: 15, lineHeight: 1 }}>✕</button>
        )}
      </div>

      {!q && (
        <div style={{ fontSize: 13, color: 'var(--muted)', margin: '8px 6px 0' }}>
          Try <em>bouchon tart</em> · <em>buttermilk pecan</em> · <em>cookies -nuts</em> · <em>bouchon 45</em>
        </div>
      )}

      {active && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12, minHeight: 18 }}>
            {loading && !shown ? 'Searching…' : shown && !shown.error && !nothing && !shown.needs_include ? (
              <>
                {shown.total} {shown.total === 1 ? 'recipe' : 'recipes'}
                {shown.corrected.length > 0 && <> · showing results for <strong style={{ color: 'var(--ink)' }}>{shown.corrected.map(c => c.to).join(', ')}</strong></>}
                {loading && ' · searching…'}
              </>
            ) : null}
          </div>

          {shown && !shown.error && shown.synonyms.length > 0 && (
            <div className="search-note">Also finding {shown.synonyms.map(s => s.also.join(', ')).join('; ')}</div>
          )}
          {shown && !shown.error && shown.excluded.length > 0 && !shown.needs_include && (
            <div className="search-note search-note-excl">
              Leaving out {shown.excluded.map(e => e.label + (e.also.length ? ' (' + e.also.join(', ') + '…)' : '')).join(', ')}.
              <span style={{ display: 'block', marginTop: 2, opacity: .8 }}>Checked against each recipe's ingredient list — always double-check for allergies.</span>
            </div>
          )}
          {shown?.needs_include && (
            <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--muted)', fontSize: 15 }}>
              Add what you're looking for too — e.g. <strong style={{ color: 'var(--ink)' }}>cookies -{shown.excluded[0]?.label || 'nuts'}</strong>
            </div>
          )}

          {shown?.error && <div style={{ padding: '14px 16px', borderRadius: 12, background: '#FEF2F2', color: '#991B1B', fontSize: 14 }}>{shown.error}</div>}

          {nothing && (
            <div style={{ textAlign: 'center', padding: '40px 20px' }}>
              <p style={{ color: 'var(--muted)', fontSize: 15, marginBottom: 10 }}>No recipes match “{shown!.query}”.</p>
              {shown!.did_you_mean && (
                <p style={{ fontSize: 16 }}>Did you mean{' '}
                  <button onClick={() => setQ(shown!.did_you_mean!)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--accent)', fontWeight: 600, fontSize: 16, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' }}>{shown!.did_you_mean}</button>?
                </p>
              )}
              {!shown!.did_you_mean && q.trim().split(/\s+/).length > 1 && (
                <p style={{ color: 'var(--muted)', fontSize: 14 }}>Every word has to match — try fewer words.</p>
              )}
            </div>
          )}

          {shown && shown.page_matches.length > 0 && (
            <Section title="On that page">
              {shown.page_matches.map(h => <Row key={h.id} h={h} />)}
            </Section>
          )}

          {shown && shown.projects.length > 0 && (
            <Section title="Recipe projects">
              {shown.projects.map(p => {
                const st = STATUS_INFO[(p.status as ProjectStatus) || 'to-try'] || STATUS_INFO['to-try']
                return (
                  <Link key={p.id} href={'/projects/' + p.id} className="search-row">
                    <span style={{ fontSize: 18 }}>🧪</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span className="search-row-title">{p.name}</span>
                      <span className="search-row-sub">{p.recipe_count} {p.recipe_count === 1 ? 'recipe' : 'recipes'}</span>
                    </span>
                    <span style={{ fontSize: 12, fontWeight: 600, padding: '3px 10px', borderRadius: 50, background: st.bg, color: st.color, whiteSpace: 'nowrap' }}>{st.label}</span>
                  </Link>
                )
              })}
            </Section>
          )}

          {shown && shown.title_matches.length > 0 && (
            <Section title="Title matches">
              {(showAll.title ? shown.title_matches : shown.title_matches.slice(0, SHOW_FIRST)).map(h => <Row key={h.id} h={h} />)}
              {!showAll.title && shown.title_matches.length > SHOW_FIRST && (
                <MoreButton n={shown.title_matches.length - SHOW_FIRST} onClick={() => setShowAll(s => ({ ...s, title: true }))} />
              )}
            </Section>
          )}

          {shown && shown.other_matches.length > 0 && (
            <Section title={shown.title_matches.length || shown.page_matches.length ? 'Also matching' : 'Matches'}>
              {(showAll.other ? shown.other_matches : shown.other_matches.slice(0, SHOW_FIRST)).map(h => <Row key={h.id} h={h} />)}
              {!showAll.other && shown.other_matches.length > SHOW_FIRST && (
                <MoreButton n={shown.other_matches.length - SHOW_FIRST} onClick={() => setShowAll(s => ({ ...s, other: true }))} />
              )}
            </Section>
          )}

          {shown && shown.total > shown.page_matches.length + shown.title_matches.length + shown.other_matches.length && (
            <p style={{ fontSize: 13, color: 'var(--muted)', textAlign: 'center', marginTop: 8 }}>
              Showing the best {shown.page_matches.length + shown.title_matches.length + shown.other_matches.length} — add another word to narrow it down.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function Section({ title, children }: { title: string, children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 22 }}>
      <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)', margin: '0 4px 8px' }}>{title}</div>
      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>{children}</div>
    </div>
  )
}

function Row({ h }: { h: SearchHit }) {
  const src = [h.source, h.page_number ? 'p. ' + h.page_number : null].filter(Boolean).join(' · ')
  return (
    <Link href={'/recipe/' + h.id} className="search-row">
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="search-row-title">{h.title}</span>
        {src && <span className="search-row-sub">{src}</span>}
        {h.why.length > 0 && <span className="search-row-why">{h.why.join(' · ')}</span>}
      </span>
      <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0, fontSize: 13, color: 'var(--muted)' }}>
        {h.favorited && <span title="Favorite" style={{ color: '#D97706' }}>★</span>}
        {h.made && <span title={h.made_count > 1 ? 'Made ' + h.made_count + ' times' : 'Made'} style={{ color: '#16A34A' }}>✓{h.made_count > 1 ? h.made_count : ''}</span>}
        <span style={{ opacity: .4 }}>›</span>
      </span>
    </Link>
  )
}

function MoreButton({ n, onClick }: { n: number, onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ width: '100%', padding: '13px 16px', border: 'none', borderTop: '1px solid var(--border)', background: 'var(--card)', color: 'var(--accent)', fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>
      Show {n} more
    </button>
  )
}
