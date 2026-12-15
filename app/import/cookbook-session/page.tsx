'use client'
import * as React from 'react'
import { useState, useRef, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Recipe, Cookbook } from '@/lib/types'
import RecipeReviewPanel from '@/components/RecipeReviewPanel'
import { pageLabel } from '@/lib/page-label'
import {
  useSession, loadLastSession, otherSessions, startNewSession, openSession, deleteSession, openDraft, isBusy,
  QueueItem, StagedPage, SessionSummary, DraftItem
} from '@/lib/cookbook-session-store'

function CookbookSessionPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()

  // Kept outside the page and on the device — see lib/cookbook-session-store.ts
  const [loaded] = useSession('loaded')
  const [saveStatus] = useSession('saveStatus')
  const [step, setStep] = useSession('step')
  const [unfinished, setUnfinished] = useState<SessionSummary[]>([])

  const [existingCookbooks, setExistingCookbooks] = useState<Cookbook[]>([])
  const [matchedCookbook, setMatchedCookbook] = useState<Cookbook | null>(null)
  const [showCookbookDropdown, setShowCookbookDropdown] = useState(false)
  const [title, setTitle] = useSession('title')
  const [author, setAuthor] = useSession('author')
  const [pubYear, setPubYear] = useSession('pubYear')

  const [stagedPages, setStagedPages] = useSession('stagedPages')
  const [selectedPageIds, setSelectedPageIds] = useSession('selectedPageIds')
  const [stagedGroups, setStagedGroups] = useSession('stagedGroups')

  const [queue, setQueue] = useSession('queue')
  const [activeId, setActiveId] = useSession('activeId')
  const [sessionId] = useSession('sessionId')
  const [draftSaved, setDraftSaved] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    fetch('/api/cookbooks').then(r => r.json()).then(d => {
      setExistingCookbooks(d.cookbooks || [])
    })
  }, [])

  useEffect(() => {
    const match = existingCookbooks.find(cb => cb.name.toLowerCase() === title.trim().toLowerCase())
    if (match) {
      setMatchedCookbook(match)
      if (!author) setAuthor(match.author || '')
      if (!pubYear) setPubYear(match.pub_year || '')
    } else {
      setMatchedCookbook(null)
    }
  }, [title, existingCookbooks])

  // Bring back the unfinished session, then open a library draft if one was asked for
  useEffect(() => {
    const draftId = searchParams.get('draft')
    let cancelled = false
    const run = async () => {
      await loadLastSession()
      if (!draftId || cancelled) return
      if (isBusy()) {
        alert('A page is still being read. Open the draft again once it finishes — nothing has been lost.')
        router.replace('/import/cookbook-session')
        return
      }
      const d = await fetch('/api/drafts').then(r => r.json())
      if (cancelled) return
      const draft = (d.drafts || []).find((dr: Record<string, unknown>) => String(dr.sessionId) === draftId)
      const items = (draft?.items || []) as DraftItem[]
      if (items.length) {
        // Only remove the library's copy once it is safely on this device
        if (await openDraft(draftId, items)) {
          await fetch('/api/drafts', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId: draftId })
          })
        }
      }
      router.replace('/import/cookbook-session')
    }
    run().catch(err => console.error('Draft load error:', err))
    return () => { cancelled = true }
  }, [searchParams, router])

  useEffect(() => {
    if (loaded && step === 'setup') otherSessions().then(setUnfinished)
  }, [loaded, step, sessionId])

  const switchCookbook = async () => {
    if (isBusy()) { alert('A page is still being read or saved. Try again when it finishes.'); return }
    if (!(await startNewSession())) alert('This session could not be saved on this device, so it was left open. Parse and save its recipes first.')
  }

  const continueSession = async (id: string) => {
    if (!(await openSession(id))) alert('That session could not be opened. Please try again.')
  }

  const discardSession = async (s: SessionSummary) => {
    if (!confirm('Delete the unfinished session for "' + s.title + '"? Its photos and unsaved recipes will be gone.')) return
    await deleteSession(s.id)
    setUnfinished(await otherSessions())
  }

  const removeItem = (item: QueueItem) => {
    if (!confirm('Remove "' + (item.recipe?.title || 'this page') + '" from this session? It has not been saved to your library.')) return
    setQueue(prev => prev.filter(i => i.id !== item.id))
  }

  const cookbookTitle = title
  const cookbookAuthor = author
  const canStart = !!title.trim()

  const startSession = async () => {
    if (!title.trim()) return
    const cb: Cookbook = {
      id: matchedCookbook?.id || title.toLowerCase().replace(/[^a-z0-9]/g, '-'),
      name: title.trim(),
      author: author.trim() || null,
      pub_year: pubYear.trim() || null,
      cover_url: matchedCookbook?.cover_url || null,
      created_at: matchedCookbook?.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString()
    }
    await fetch('/api/cookbooks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cb)
    })
    setStep('import')
  }

  const saveDraft = async (currentQueue: QueueItem[]) => {
    const saveable = currentQueue.filter(i => i.status === 'review' && i.recipe)
    if (!saveable.length) return
    await fetch('/api/drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId,
        items: saveable.map(i => ({ id: i.id, recipe: i.recipe, cookbookTitle, cookbookAuthor }))
      })
    })
    setDraftSaved(true)
    setTimeout(() => setDraftSaved(false), 2000)
  }

  const addPhoto = (file: File) => {
    const preview = URL.createObjectURL(file)
    setStagedPages(prev => [...prev, { id: crypto.randomUUID(), file, preview }])
  }

  const removeStagedPage = (id: string) => {
    setStagedPages(prev => prev.filter(p => p.id !== id))
    setSelectedPageIds(prev => prev.filter(x => x !== id))
  }

  const toggleSelectPage = (id: string) => {
    setSelectedPageIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    )
  }

  const groupSelected = () => {
    const pages = stagedPages.filter(p => selectedPageIds.includes(p.id))
    if (pages.length < 2) return
    setStagedGroups(prev => [...prev, { id: crypto.randomUUID(), pages, status: 'pending', error: null }])
    setStagedPages(prev => prev.filter(p => !selectedPageIds.includes(p.id)))
    setSelectedPageIds([])
  }

  const ungroupGroup = (groupId: string) => {
    const group = stagedGroups.find(g => g.id === groupId)
    if (!group) return
    setStagedPages(prev => [...prev, ...group.pages])
    setStagedGroups(prev => prev.filter(g => g.id !== groupId))
  }

  const compressFile = (f: File, index: number): Promise<File> => {
    return new Promise((resolve) => {
      const img = new Image()
      const url = URL.createObjectURL(f)
      img.onload = () => {
        URL.revokeObjectURL(url)
        const canvas = document.createElement('canvas')
        let { width, height } = img
        const maxDim = 900
        if (width > maxDim || height > maxDim) {
          if (width > height) { height = Math.round(height * maxDim / width); width = maxDim }
          else { width = Math.round(width * maxDim / height); height = maxDim }
        }
        canvas.width = width; canvas.height = height
        const ctx = canvas.getContext('2d')
        if (ctx) ctx.drawImage(img, 0, 0, width, height)
        canvas.toBlob(blob => {
          resolve(blob ? new File([blob], 'page_' + (index + 1) + '.jpg', { type: 'image/jpeg' }) : f)
        }, 'image/jpeg', 0.75)
      }
      img.onerror = () => { URL.revokeObjectURL(url); resolve(f) }
      img.src = url
    })
  }

  // Core parse function — handles single pages and groups
  const parsePages = async (pages: StagedPage[], groupId?: string) => {
    if (!pages.length) return

    if (groupId) {
      setStagedGroups(prev => prev.map(g => g.id === groupId ? { ...g, status: 'parsing', error: null } : g))
    } else {
      setStagedPages(prev => prev.filter(p => !pages.map(x => x.id).includes(p.id)))
      setSelectedPageIds(prev => prev.filter(x => !pages.map(p => p.id).includes(x)))
    }

    const placeholderId = crypto.randomUUID()
    setQueue(prev => [...prev, {
      id: placeholderId, pages, status: 'parsing', recipe: null, error: null
    }])

    try {
      const fd = new FormData()
      const converted = await Promise.all(pages.map((p, i) => compressFile(p.file, i)))
      converted.forEach(f => fd.append('images', f))
      fd.append('batch_mode', 'true')

      const res = await fetch('/api/parse-image', { method: 'POST', body: fd })
      if (!res.ok) throw new Error(res.status === 504 ? 'Timed out — try fewer pages' : 'Server error ' + res.status)
      let data: Record<string, unknown>
      try { data = await res.json() as Record<string, unknown> } catch { throw new Error('Timed out — try fewer pages') }
      if (data.error) throw new Error(data.error as string)

      const recipes: unknown[] = Array.isArray(data.recipes) ? data.recipes : [data.recipes || data.recipe]

      if (groupId) setStagedGroups(prev => prev.filter(g => g.id !== groupId))

      const newItems: QueueItem[] = recipes.map((r: unknown) => {
        const rd = r as Record<string, unknown>
        const recipe: Partial<Recipe> = {
          ...rd as Partial<Recipe>,
          id: crypto.randomUUID(),
          source: cookbookTitle || rd.source as string,
          source_type: 'cookbook' as const,
          made: false, favorited: false, made_log: [], gallery_urls: [],
          dietary_tags: rd.dietary_tags as string[] || [],
          collections: [], tags: rd.tags as string[] || [],
          share_token: null,
          created_at: new Date().toISOString(), updated_at: new Date().toISOString()
        }
        return {
          id: crypto.randomUUID(), pages, status: 'review' as const, recipe, error: null
        }
      })

      setQueue(prev => [...prev.filter(i => i.id !== placeholderId), ...newItems])
      if (newItems.length > 0) setActiveId(newItems[0].id)

    } catch (e: unknown) {
      const errorMsg = e instanceof Error ? e.message : 'Parse failed'
      setQueue(prev => prev.map(i => i.id === placeholderId ? { ...i, status: 'error' as const, error: errorMsg } : i))
      if (groupId) setStagedGroups(prev => prev.map(g => g.id === groupId ? { ...g, status: 'error', error: errorMsg } : g))
    }
  }

  const retryItem = async (item: QueueItem) => {
    if (!item.pages.length) return
    const update = (id: string, patch: Partial<QueueItem>) =>
      setQueue(prev => prev.map(i => i.id === id ? { ...i, ...patch } : i))
    update(item.id, { status: 'parsing', error: null })
    try {
      const fd = new FormData()
      const converted = await Promise.all(item.pages.map((p, i) => compressFile(p.file, i)))
      converted.forEach(f => fd.append('images', f))
      fd.append('batch_mode', 'true')
      const res = await fetch('/api/parse-image', { method: 'POST', body: fd })
      if (!res.ok) throw new Error(res.status === 504 ? 'Timed out — try fewer pages' : 'Server error ' + res.status)
      let data: Record<string, unknown>
      try { data = await res.json() as Record<string, unknown> } catch { throw new Error('Timed out') }
      if (data.error) throw new Error(data.error as string)
      const recipes: unknown[] = Array.isArray(data.recipes) ? data.recipes : [data.recipes || data.recipe]
      const rd = recipes[0] as Record<string, unknown>
      const recipe: Partial<Recipe> = {
        ...rd as Partial<Recipe>, id: item.recipe?.id || crypto.randomUUID(),
        source: cookbookTitle || rd.source as string, source_type: 'cookbook' as const,
        made: false, favorited: false, made_log: [], gallery_urls: [],
        dietary_tags: rd.dietary_tags as string[] || [], collections: [],
        tags: rd.tags as string[] || [], share_token: null,
        created_at: new Date().toISOString(), updated_at: new Date().toISOString()
      }
      update(item.id, { status: 'review', recipe })
      setActiveId(item.id)
    } catch (e: unknown) {
      update(item.id, { status: 'error', error: e instanceof Error ? e.message : 'Failed' })
    }
  }

  const saveItem = async (id: string) => {
    const item = queue.find(i => i.id === id)
    if (!item?.recipe) return
    setQueue(prev => prev.map(i => i.id === id ? { ...i, status: 'saving', error: null } : i))
    try {
      const res = await fetch('/api/recipes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item.recipe)
      })
      if (!res.ok) throw new Error('Save failed')
      const subRecipes = (item.recipe.sub_recipes || [])
      const excluded = ((item.recipe as Record<string, unknown>).excluded_sub_recipes as number[] || [])
      const toSave = subRecipes.filter((_: unknown, i: number) => !excluded.includes(i))
      for (const sr of toSave) {
        await fetch('/api/recipes', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...sr, id: crypto.randomUUID(), source: item.recipe.source,
            source_url: item.recipe.source_url || null, source_type: 'cookbook',
            made: false, favorited: false, made_log: [], gallery_urls: [], collections: [],
            tags: (sr as unknown as Record<string, unknown>).tags as string[] || [],
            dietary_tags: (sr as unknown as Record<string, unknown>).dietary_tags as string[] || [],
            share_token: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString()
          })
        })
      }
      setQueue(prev => prev.map(i => i.id === id ? { ...i, status: 'saved' } : i))
      setActiveId(null)
    } catch {
      setQueue(prev => prev.map(i => i.id === id ? { ...i, status: 'review', error: 'Could not save — tap Save to try again' } : i))
    }
  }

  const updateRecipe = (id: string, updated: Partial<Recipe>) => {
    setQueue(prev => prev.map(i => i.id === id ? { ...i, recipe: updated } : i))
  }

  const savedCount = queue.filter(i => i.status === 'saved').length
  const reviewCount = queue.filter(i => i.status === 'review').length
  const hasStagedContent = stagedPages.length > 0 || stagedGroups.length > 0

  const statusColor = (s: QueueItem['status']) =>
    ({ saved: 'var(--green)', error: 'var(--red)', review: 'var(--accent)', parsing: 'var(--muted)', saving: 'var(--muted)' }[s])
  const statusLabel = (s: QueueItem['status']) =>
    ({ saved: 'Saved', error: 'Parse error', review: 'Ready to review', parsing: 'Parsing...', saving: 'Saving...' }[s])

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cream)' }}>

      {/* HEADER */}
      <div style={{ background: 'var(--card)', borderBottom: '1px solid var(--border)', position: 'sticky', top: 0, zIndex: 50 }}>
        <div style={{ maxWidth: 700, margin: '0 auto', padding: '0 16px', height: 56, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Link href="/import/batch" style={{ color: 'var(--muted)', textDecoration: 'none', fontSize: 20 }}>←</Link>
            <div>
              <div style={{ fontWeight: 600, fontSize: 15 }}>📚 Cookbook Session</div>
              {step === 'import' && cookbookTitle && (
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>{cookbookTitle}{cookbookAuthor ? ' · ' + cookbookAuthor : ''}</div>
              )}
            </div>
          </div>
          {step === 'import' && (
            <div style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'right' }}>
              {queue.filter(i => i.status !== 'parsing').length > 0 && (
                <div>{queue.filter(i => i.status !== 'parsing').length} recipes · {savedCount} saved</div>
              )}
              <button onClick={switchCookbook}
                style={{ background: 'none', border: 'none', padding: '4px 0', color: 'var(--accent)', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                Switch Cookbook
              </button>
            </div>
          )}
        </div>
      </div>

      <div style={{ maxWidth: 700, margin: '0 auto', padding: '20px 16px 100px' }}>

        {/* ── SETUP ── */}
        {loaded && step === 'setup' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {unfinished.map(u => (
              <div key={u.id} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 14, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 600 }}>{u.title}</div>
                  <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>
                    Unfinished · {[
                      u.pages ? u.pages + (u.pages === 1 ? ' page' : ' pages') : '',
                      u.recipes ? u.recipes + ' to review' : ''
                    ].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <button onClick={() => continueSession(u.id)} className="btn btn-primary" style={{ padding: '9px 14px', fontSize: 14 }}>Continue</button>
                <button aria-label={'Delete unfinished session for ' + u.title} onClick={() => discardSession(u)}
                  style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 16, padding: 8, cursor: 'pointer', fontFamily: 'inherit' }}>✕</button>
              </div>
            ))}
            <p style={{ fontSize: 14, color: 'var(--muted)' }}>
              Search for an existing cookbook or type a new title to create one. Author and year auto-fill for existing cookbooks.
            </p>
            <div style={{ background: 'var(--card)', borderRadius: 14, padding: 20, display: 'flex', flexDirection: 'column', gap: 14, border: '1px solid var(--border)' }}>
              <div style={{ position: 'relative' }}>
                <label style={{ fontSize: 11, fontWeight: 600, letterSpacing: .8, textTransform: 'uppercase', color: 'var(--muted)', display: 'block', marginBottom: 6 }}>Cookbook Title *</label>
                <input
                  className="input"
                  style={{ fontSize: 16 }}
                  placeholder="Search or create a cookbook…"
                  value={title}
                  autoFocus
                  autoComplete="off"
                  onChange={e => {
                    setTitle(e.target.value)
                    setMatchedCookbook(null)
                    setShowCookbookDropdown(true)
                  }}
                  onFocus={() => setShowCookbookDropdown(true)}
                  onBlur={() => setTimeout(() => setShowCookbookDropdown(false), 150)}
                />
                {showCookbookDropdown && (
                  (() => {
                    const filtered = existingCookbooks.filter(cb =>
                      title.trim() === '' || cb.name.toLowerCase().includes(title.trim().toLowerCase())
                    ).slice(0, 6)
                    const exactMatch = existingCookbooks.some(cb => cb.name.toLowerCase() === title.trim().toLowerCase())
                    if (filtered.length === 0 && title.trim() === '') return null
                    return (
                      <div style={{
                        position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 50,
                        background: 'var(--card)', border: '1px solid var(--border)',
                        borderRadius: 10, marginTop: 4, overflow: 'hidden',
                        boxShadow: '0 4px 16px rgba(0,0,0,0.10)'
                      }}>
                        {filtered.map(cb => (
                          <div
                            key={cb.id}
                            onMouseDown={() => {
                              setTitle(cb.name)
                              setAuthor(cb.author || '')
                              setPubYear(cb.pub_year || '')
                              setMatchedCookbook(cb)
                              setShowCookbookDropdown(false)
                            }}
                            style={{
                              padding: '10px 14px', cursor: 'pointer', borderBottom: '1px solid var(--border)',
                              fontSize: 14, display: 'flex', flexDirection: 'column', gap: 2
                            }}
                            onMouseEnter={e => (e.currentTarget.style.background = 'var(--cream)')}
                            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                          >
                            <span style={{ fontWeight: 500 }}>{cb.name}</span>
                            {(cb.author || cb.pub_year) && (
                              <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                                {[cb.author, cb.pub_year].filter(Boolean).join(' · ')}
                              </span>
                            )}
                          </div>
                        ))}
                        {!exactMatch && title.trim().length > 0 && (
                          <div
                            onMouseDown={() => setShowCookbookDropdown(false)}
                            style={{
                              padding: '10px 14px', cursor: 'default',
                              fontSize: 13, color: 'var(--accent)', fontWeight: 500
                            }}
                          >
                            ＋ Create new: "{title.trim()}"
                          </div>
                        )}
                      </div>
                    )
                  })()
                )}
                {matchedCookbook && (
                  <div style={{ marginTop: 6, fontSize: 12, color: 'var(--green)', fontWeight: 500 }}>✓ Continuing existing cookbook — details auto-filled</div>
                )}
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, letterSpacing: .8, textTransform: 'uppercase', color: 'var(--muted)', display: 'block', marginBottom: 6 }}>Author(s)</label>
                <input className="input" style={{ fontSize: 16 }} placeholder="e.g. Thomas Keller" value={author} onChange={e => setAuthor(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, letterSpacing: .8, textTransform: 'uppercase', color: 'var(--muted)', display: 'block', marginBottom: 6 }}>Publication Year</label>
                <input className="input" style={{ fontSize: 16 }} placeholder="e.g. 2012" value={pubYear} onChange={e => setPubYear(e.target.value)} />
              </div>
            </div>
            <div style={{ background: 'var(--card)', borderRadius: 12, padding: '12px 16px', border: '1px solid var(--border)', fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }}>
              💡 Add pages, tap to select which belong together, group them, then parse each group or page individually.
            </div>
            <button onClick={startSession} disabled={!canStart} className="btn btn-primary"
              style={{ padding: '14px', fontSize: 16, borderRadius: 12, opacity: canStart ? 1 : .4 }}>
              Start Importing →
            </button>
          </div>
        )}

        {/* ── IMPORT ── */}
        {step === 'import' && (
          <div>

            {/* CAMERA BUTTON */}
            <div onClick={() => fileRef.current?.click()} style={{
              background: 'var(--accent)', borderRadius: 16, padding: '22px 20px',
              textAlign: 'center', cursor: 'pointer', marginBottom: 14,
              boxShadow: '0 4px 20px rgba(29,78,216,.2)', transition: 'transform .15s'
            }}
              onTouchStart={e => (e.currentTarget as HTMLDivElement).style.transform = 'scale(.97)'}
              onTouchEnd={e => (e.currentTarget as HTMLDivElement).style.transform = 'scale(1)'}
            >
              <input ref={fileRef} type="file" accept="image/*" multiple
                onChange={e => { if (e.target.files) Array.from(e.target.files).forEach(addPhoto); e.target.value = '' }}
                style={{ display: 'none' }} />
              <div style={{ fontSize: 34, marginBottom: 5 }}>📷</div>
              <div style={{ color: '#fff', fontSize: 17, fontWeight: 600 }}>Add Page</div>
              <div style={{ color: 'rgba(255,255,255,.7)', fontSize: 12, marginTop: 3 }}>
                Tap to add — group multi-page recipes, then parse
              </div>
            </div>

            {saveStatus === 'saved' && (
              <div style={{ fontSize: 13, color: 'var(--muted)', textAlign: 'center', marginBottom: 12 }}>
                ✓ Kept on this device — you can leave and come back
              </div>
            )}
            {saveStatus === 'error' && (
              <div role="alert" style={{ fontSize: 13, color: 'var(--red)', textAlign: 'center', marginBottom: 12 }}>
                This device could not store your pages. Parse and save before closing the app.
              </div>
            )}

            {/* ── UNGROUPED PAGES ── */}
            {stagedPages.length > 0 && (
              <div style={{ background: 'var(--card)', borderRadius: 14, padding: 14, border: '1px solid var(--border)', marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: .6 }}>
                    {stagedPages.length} {stagedPages.length === 1 ? 'page' : 'pages'} staged
                  </div>
                  {selectedPageIds.length === 0 && (
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>tap to select</div>
                  )}
                </div>

                {/* Thumbnail strip */}
                <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4, marginBottom: 12 }}>
                  {stagedPages.map((page, idx) => {
                    const isSelected = selectedPageIds.includes(page.id)
                    return (
                      <div key={page.id} style={{ position: 'relative', flexShrink: 0 }}
                        onClick={() => toggleSelectPage(page.id)}>
                        <img src={page.preview} alt={`Page ${idx + 1}`}
                          style={{
                            width: 68, height: 80, objectFit: 'cover', borderRadius: 8, display: 'block',
                            outline: isSelected ? '3px solid var(--accent)' : '2px solid transparent',
                          }} />
                        <div style={{
                          position: 'absolute', bottom: 0, left: 0, right: 0,
                          background: isSelected ? 'var(--accent)' : 'rgba(0,0,0,0.5)',
                          color: '#fff', fontSize: 10, fontWeight: 700, textAlign: 'center',
                          borderRadius: '0 0 8px 8px', padding: '2px 0'
                        }}>
                          {idx + 1}
                        </div>
                        {isSelected && (
                          <div style={{
                            position: 'absolute', top: 3, left: 3, background: 'var(--accent)',
                            borderRadius: '50%', width: 18, height: 18, display: 'flex',
                            alignItems: 'center', justifyContent: 'center', fontSize: 10, color: '#fff', fontWeight: 700
                          }}>✓</div>
                        )}
                        <button onClick={e => { e.stopPropagation(); removeStagedPage(page.id) }}
                          style={{
                            position: 'absolute', top: -6, right: -6, background: '#1e293b',
                            color: '#fff', border: 'none', borderRadius: '50%', width: 20, height: 20,
                            fontSize: 10, cursor: 'pointer', display: 'flex', alignItems: 'center',
                            justifyContent: 'center', fontFamily: 'inherit', lineHeight: 1, fontWeight: 700
                          }}>✕</button>
                      </div>
                    )
                  })}
                </div>

                {/* Context-sensitive actions */}
                <div style={{ display: 'flex', gap: 8 }}>
                  {selectedPageIds.length === 0 && (
                    <div style={{ fontSize: 12, color: 'var(--muted)', padding: '8px 2px', lineHeight: 1.4 }}>
                      Tap a page to select it. Select 2+ pages to group them, or 1 page to parse it directly.
                    </div>
                  )}
                  {selectedPageIds.length === 1 && (
                    <>
                      <button
                        onClick={() => {
                          const page = stagedPages.find(p => p.id === selectedPageIds[0])
                          if (page) { setSelectedPageIds([]); parsePages([page]) }
                        }}
                        style={{ flex: 1, background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 10, padding: '11px', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                        Parse this page →
                      </button>
                      <button onClick={() => setSelectedPageIds([])}
                        style={{ background: 'var(--tag)', color: 'var(--ink)', border: '1px solid var(--border)', borderRadius: 10, padding: '11px 14px', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                        Clear
                      </button>
                    </>
                  )}
                  {selectedPageIds.length >= 2 && (
                    <>
                      <button onClick={groupSelected}
                        style={{ flex: 1, background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 10, padding: '11px', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                        Group {selectedPageIds.length} pages
                      </button>
                      <button onClick={() => setSelectedPageIds([])}
                        style={{ background: 'var(--tag)', color: 'var(--ink)', border: '1px solid var(--border)', borderRadius: 10, padding: '11px 14px', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                        Clear
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* ── GROUPS ── */}
            {stagedGroups.map((group, gIdx) => (
              <div key={group.id} style={{
                background: 'var(--card)', borderRadius: 14, padding: 14,
                border: '2px solid ' + (group.status === 'error' ? 'var(--red)' : 'var(--accent)'),
                marginBottom: 10
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: group.status === 'error' ? 'var(--red)' : 'var(--accent)' }}>
                    Group {gIdx + 1} · {group.pages.length} pages
                  </div>
                  {group.status !== 'parsing' && (
                    <button onClick={() => ungroupGroup(group.id)}
                      style={{ fontSize: 11, color: 'var(--muted)', background: 'none', border: '1px solid var(--border)', borderRadius: 6, padding: '3px 8px', cursor: 'pointer', fontFamily: 'inherit' }}>
                      Ungroup
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                  {group.pages.map((page, idx) => (
                    <div key={page.id} style={{ position: 'relative', flexShrink: 0 }}>
                      <img src={page.preview} alt=""
                        style={{ width: 60, height: 70, objectFit: 'cover', borderRadius: 6, display: 'block' }} />
                      <div style={{
                        position: 'absolute', bottom: 0, left: 0, right: 0, background: 'rgba(0,0,0,0.5)',
                        color: '#fff', fontSize: 9, fontWeight: 700, textAlign: 'center',
                        borderRadius: '0 0 6px 6px', padding: '1px 0'
                      }}>{idx + 1}</div>
                    </div>
                  ))}
                </div>
                {group.error && (
                  <div style={{ fontSize: 12, color: 'var(--red)', marginBottom: 8 }}>{group.error}</div>
                )}
                <button
                  onClick={() => parsePages(group.pages, group.id)}
                  disabled={group.status === 'parsing'}
                  style={{
                    width: '100%',
                    background: group.status === 'parsing' ? 'var(--muted)' : group.status === 'error' ? 'var(--red)' : 'var(--accent)',
                    color: '#fff', border: 'none', borderRadius: 10, padding: '12px', fontSize: 14,
                    fontWeight: 600, cursor: group.status === 'parsing' ? 'default' : 'pointer',
                    fontFamily: 'inherit', transition: 'background .15s'
                  }}>
                  {group.status === 'parsing' ? '⏳ Parsing...' : group.status === 'error' ? 'Retry parse →' : `Parse ${group.pages.length} pages →`}
                </button>
              </div>
            ))}

            {/* ── REVIEW QUEUE ── */}
            {queue.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                {reviewCount > 0 && (
                  <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: .8, textTransform: 'uppercase', color: 'var(--muted)', marginTop: 4, marginBottom: 2 }}>
                    {reviewCount} {reviewCount === 1 ? 'recipe' : 'recipes'} ready to review
                  </div>
                )}
                {queue.map(item => (
                  <div key={item.id}
                    onClick={() => item.status === 'review' && setActiveId(item.id === activeId ? null : item.id)}
                    style={{
                      background: 'var(--card)', borderRadius: 12, overflow: 'hidden',
                      border: '1.5px solid ' + (activeId === item.id ? 'var(--accent)' : 'var(--border)'),
                      cursor: item.status === 'review' ? 'pointer' : 'default'
                    }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px' }}>
                      {item.pages[0]
                        ? <img src={item.pages[0].preview} alt="" style={{ width: 48, height: 52, objectFit: 'cover', borderRadius: 8, flexShrink: 0 }} />
                        : <div style={{ width: 48, height: 52, borderRadius: 8, background: 'var(--tag)', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22 }}>📄</div>
                      }
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.status === 'parsing' ? 'Parsing...' : item.recipe?.title || 'Recipe'}
                        </div>
                        <div style={{ fontSize: 12, color: item.error ? 'var(--red)' : statusColor(item.status), marginTop: 2 }}>
                          {item.error ? item.error : statusLabel(item.status)}
                        </div>
                        {item.recipe?.page_number && (
                          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 1 }}>{pageLabel(item.recipe.page_number)}</div>
                        )}
                      </div>
                      <div style={{ flexShrink: 0 }}>
                        {item.status === 'review' && (
                          <button onClick={e => { e.stopPropagation(); saveItem(item.id) }}
                            style={{ background: 'var(--green)', color: '#fff', border: 'none', borderRadius: 8, padding: '7px 14px', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', fontWeight: 500 }}>
                            Save
                          </button>
                        )}
                        {item.status === 'error' && item.pages.length > 0 && (
                          <button onClick={e => { e.stopPropagation(); retryItem(item) }}
                            style={{ background: 'var(--tag)', color: 'var(--ink)', border: '1px solid var(--border)', borderRadius: 8, padding: '7px 12px', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                            Retry
                          </button>
                        )}
                        {(item.status === 'review' || item.status === 'error') && (
                          <button aria-label="Remove from session" onClick={e => { e.stopPropagation(); removeItem(item) }}
                            style={{ background: 'none', color: 'var(--muted)', border: 'none', padding: '7px 6px', fontSize: 15, cursor: 'pointer', fontFamily: 'inherit' }}>
                            ✕
                          </button>
                        )}
                        {item.status === 'saved' && <span style={{ fontSize: 20, color: 'var(--green)' }}>✓</span>}
                        {(item.status === 'parsing' || item.status === 'saving') && <span style={{ fontSize: 13, color: 'var(--muted)' }}>...</span>}
                      </div>
                    </div>
                    {activeId === item.id && item.status === 'review' && item.recipe && (
                      <div style={{ borderTop: '1px solid var(--border)', padding: 16 }} onClick={e => e.stopPropagation()}>
                        <RecipeReviewPanel
                          recipe={item.recipe} compact={true}
                          onChange={(updated) => updateRecipe(item.id, updated as Partial<Recipe>)}
                          onSave={() => saveItem(item.id)}
                          saving={queue.find(q => q.id === item.id)?.status === 'saving'}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* BOTTOM ACTIONS */}
            {(hasStagedContent || queue.length > 0) && (
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <Link href="/" className="btn btn-ghost" style={{ flex: 1, textAlign: 'center', padding: '12px' }}>
                  Done for now
                </Link>
                {reviewCount > 0 && (
                  <button onClick={() => saveDraft(queue)}
                    style={{ flex: 1, padding: '12px', background: '#FEF9C3', border: '1px solid #FDE047', borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 500, color: '#854D0E' }}>
                    {draftSaved ? '✓ Saved!' : 'Save draft'}
                  </button>
                )}
                {savedCount > 0 && (
                  <Link href={'/?source=' + encodeURIComponent(cookbookTitle)} className="btn btn-primary" style={{ flex: 1, textAlign: 'center', padding: '12px' }}>
                    View in Library
                  </Link>
                )}
              </div>
            )}

          </div>
        )}
      </div>
    </div>
  )
}

export default function CookbookSessionPage() {
  return (
    <Suspense fallback={<div style={{ padding: 80 }} />}>
      <CookbookSessionPageInner />
    </Suspense>
  )
}
