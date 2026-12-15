'use client'
import * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { STATUS_INFO } from '@/lib/project-ui'
import { ProjectStatus } from '@/lib/types'
import { pageLabel } from '@/lib/page-label'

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

interface AskPick { id: string, title: string, source: string | null, page_number: string | null, favorited: boolean, made: boolean, why: string }
interface AskState { forQ: string, loading: boolean, answer: string, picks: AskPick[], error: string | null }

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
  const [focused, setFocused] = useState(false)
  const [prefs, setPrefs] = useState<{ recent: string[], saved: string[] }>({ recent: [], saved: [] })
  const [ask, setAsk] = useState<AskState | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Recent and saved searches (shared between phone and desktop)
  useEffect(() => {
    fetch('/api/search/prefs').then(r => r.json()).then(d => setPrefs({ recent: d.recent || [], saved: d.saved || [] })).catch(() => {})
  }, [])
  const prefsAction = (action: string, term?: string) => {
    fetch('/api/search/prefs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, q: term }) })
      .then(r => r.json()).then(d => { if (d.recent) setPrefs({ recent: d.recent, saved: d.saved || [] }) }).catch(() => {})
  }
  const remember = () => { const t = q.trim(); if (t.length >= 2) prefsAction('recent', t) }
  const isSaved = prefs.saved.some(x => x.toLowerCase() === q.trim().toLowerCase())
  const run = (term: string) => { setQ(term); setFocused(false); inputRef.current?.blur(); prefsAction('recent', term) }

  // Ask Claude about the library (plain-English question)
  const askClaude = async () => {
    const question = q.trim()
    if (question.length < 2) return
    remember()
    setAsk({ forQ: question, loading: true, answer: '', picks: [], error: null })
    try {
      const res = await fetch('/api/search/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question }) })
      const d = await res.json()
      setAsk({ forQ: question, loading: false, answer: d.answer || '', picks: d.picks || [], error: res.ok ? null : (d.error || 'Claude could not answer') })
    } catch {
      setAsk({ forQ: question, loading: false, answer: '', picks: [], error: 'Claude could not answer — check your connection.' })
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const askShown = ask && ask.forQ === q.trim() ? ask : null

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
    <>
      {/* Stays at the top while scrolling */}
      <div className="search-sticky">
      <div style={{ position: 'relative' }}>
        <svg className="library-search-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
        <input
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
          className="input library-search-input"
          placeholder="Search your recipes"
          value={q}
          ref={inputRef}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={e => { setQ(e.target.value); if (window.scrollY > 0) window.scrollTo(0, 0) }}
          onKeyDown={e => { if (e.key === 'Escape') clear(); if (e.key === 'Enter') { remember(); (e.target as HTMLInputElement).blur() } }}
          aria-label="Search your recipes"
        />
        {q && (
          <button onClick={clear} aria-label="Clear search" style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', width: 30, height: 30, borderRadius: '50%', border: 'none', background: 'var(--tag)', color: 'var(--muted)', cursor: 'pointer', fontSize: 15, lineHeight: 1 }}>✕</button>
        )}
      </div>

      {/* Recent searches — shown when the empty search bar is tapped */}
      {focused && !q && prefs.recent.length > 0 && (
        <div style={{ marginTop: 8, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', padding: '10px 16px 4px' }}>
            <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)', flex: 1 }}>Recent searches</span>
            <button onMouseDown={e => e.preventDefault()} onClick={() => prefsAction('clear-recent')} style={{ background: 'none', border: 'none', color: 'var(--accent)', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>Clear</button>
          </div>
          {prefs.recent.map(r => (
            <div key={r} style={{ display: 'flex', alignItems: 'center' }}>
              <button onMouseDown={e => e.preventDefault()} onClick={() => run(r)} className="search-recent">
                <span style={{ opacity: .45 }}>🕘</span> {r}
              </button>
              <button onMouseDown={e => e.preventDefault()} onClick={() => prefsAction('forget', r)} aria-label={'Remove ' + r} style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 14, padding: '10px 16px', cursor: 'pointer' }}>✕</button>
            </div>
          ))}
        </div>
      )}
      </div>

      {/* Saved searches — one tap to run */}
      {!active && !(focused && prefs.recent.length > 0 && !q) && (
        prefs.saved.length > 0 ? (
          <div className="search-chips">
            {prefs.saved.map(sv => (
              <button key={sv} onClick={() => run(sv)} className="search-chip">★ {sv}</button>
            ))}
          </div>
        ) : !q ? (
          <div style={{ fontSize: 13, color: 'var(--muted)', margin: '8px 6px 0' }}>
            Try <em>bouchon tart</em> · <em>buttermilk pecan</em> · <em>cookies -nuts</em> · <em>bouchon 45</em>
          </div>
        ) : null
      )}

      {active && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12, minHeight: 18 }}>
            {loading && !shown ? 'Searching…' : shown && !shown.error && !nothing && !shown.needs_include ? (
              <>
                {shown.total} {shown.total === 1 ? 'recipe' : 'recipes'}
                {shown.corrected.length > 0 && <> · showing results for <strong style={{ color: 'var(--ink)' }}>{shown.corrected.map(c => c.to).join(', ')}</strong></>}
                {loading && ' · searching…'}
                <button onClick={() => prefsAction(isSaved ? 'unsave' : 'save', q.trim())} className="search-save">
                  {isSaved ? '★ Saved' : '☆ Save search'}
                </button>
              </>
            ) : null}
          </div>

          {/* Claude's picks */}
          {askShown && (
            <div style={{ marginBottom: 22 }}>
              <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: '#7C3AED', margin: '0 4px 8px' }}>✨ Claude's suggestions</div>
              <div style={{ background: '#FAF5FF', border: '1px solid #E9D5FF', borderRadius: 14, overflow: 'hidden' }}>
                {askShown.loading && <div style={{ padding: '16px', fontSize: 14, color: '#6B21A8' }}>Claude is looking through your recipes… (this can take up to a minute)</div>}
                {askShown.error && <div style={{ padding: '16px', fontSize: 14, color: '#991B1B' }}>{askShown.error}</div>}
                {!askShown.loading && !askShown.error && (
                  <>
                    {askShown.answer && <div style={{ padding: '14px 16px', fontSize: 14, color: '#4C1D95', lineHeight: 1.5 }}>{askShown.answer}</div>}
                    {askShown.picks.map(pk => (
                      <Row key={pk.id} onOpen={remember} h={{ id: pk.id, title: pk.title, source: pk.source, page_number: pk.page_number, favorited: pk.favorited, made: pk.made, made_count: 0, why: [pk.why] }} />
                    ))}
                    <div style={{ padding: '8px 16px 12px', fontSize: 12, color: '#7C3AED' }}>Claude's picks from your library — its reasons are suggestions; your recipes are unchanged.</div>
                  </>
                )}
              </div>
            </div>
          )}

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
              {!shown!.did_you_mean && q.trim().split(/\s+/).length > 1 && !askShown && (
                <p style={{ color: 'var(--muted)', fontSize: 14 }}>Every word has to match — try fewer words, or ask Claude.</p>
              )}
            </div>
          )}

          {shown && shown.page_matches.length > 0 && (
            <Section title="On that page">
              {shown.page_matches.map(h => <Row key={h.id} h={h} onOpen={remember} />)}
            </Section>
          )}

          {shown && shown.projects.length > 0 && (
            <Section title="Recipe projects">
              {shown.projects.map(p => {
                const st = STATUS_INFO[(p.status as ProjectStatus) || 'to-try'] || STATUS_INFO['to-try']
                return (
                  <Link key={p.id} href={'/projects/' + p.id} className="search-row" onClick={remember}>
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
              {(showAll.title ? shown.title_matches : shown.title_matches.slice(0, SHOW_FIRST)).map(h => <Row key={h.id} h={h} onOpen={remember} />)}
              {!showAll.title && shown.title_matches.length > SHOW_FIRST && (
                <MoreButton n={shown.title_matches.length - SHOW_FIRST} onClick={() => setShowAll(s => ({ ...s, title: true }))} />
              )}
            </Section>
          )}

          {shown && shown.other_matches.length > 0 && (
            <Section title={shown.title_matches.length || shown.page_matches.length ? 'Also matching' : 'Matches'}>
              {(showAll.other ? shown.other_matches : shown.other_matches.slice(0, SHOW_FIRST)).map(h => <Row key={h.id} h={h} onOpen={remember} />)}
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

          {shown && !shown.error && !shown.needs_include && !askShown && (
            <button onClick={askClaude} className="search-ask">
              ✨ Ask Claude: “{q.trim()}”
              <span style={{ display: 'block', fontSize: 12, fontWeight: 400, opacity: .8, marginTop: 2 }}>For questions like “something with leftover egg whites” or “an easy dessert for 12”</span>
            </button>
          )}
        </div>
      )}
    </>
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

function Row({ h, onOpen }: { h: SearchHit, onOpen?: () => void }) {
  const src = [h.source, pageLabel(h.page_number)].filter(Boolean).join(' · ')
  return (
    <Link href={'/recipe/' + h.id} className="search-row" onClick={onOpen}>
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
