'use client'
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AddedRecipe } from '@/lib/home-types'
import HomePicture from '@/components/HomePicture'

const dayName = (iso: string) => {
  const d = new Date(iso), today = new Date(), yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' })
}

// Everything added to the library, newest first, grouped by day
export default function RecentlyAddedPage() {
  const [recipes, setRecipes] = useState<AddedRecipe[]>([])
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async (offset: number) => {
    setLoading(true); setFailed(false)
    try {
      const res = await fetch('/api/recipes/recent?offset=' + offset)
      if (!res.ok) throw new Error()
      const d: { recipes: AddedRecipe[], more: boolean } = await res.json()
      setRecipes(prev => offset === 0 ? d.recipes : [...prev, ...d.recipes.filter(r => !prev.some(p => p.id === r.id))])
      setMore(d.more)
    } catch { setFailed(true) }
    setLoading(false)
  }, [])
  useEffect(() => { load(0) }, [load])

  const days: { name: string, recipes: AddedRecipe[] }[] = []
  recipes.forEach(r => {
    const name = dayName(r.added_at)
    if (days.length && days[days.length - 1].name === name) days[days.length - 1].recipes.push(r)
    else days.push({ name, recipes: [r] })
  })

  return (
    <div className="page-wrap">
      <div className="page-head">
        <h1 className="page-title">Recently Added</h1>
        <Link href="/bulk-tags" className="home-link" style={{ marginLeft: 'auto' }}>Bulk Tags</Link>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        {days.map(day => (
          <section key={day.name}>
            <h2 className="list-group-title">{day.name}</h2>
            <div className="list-group">
              {day.recipes.map(r => (
                <Link key={r.id} href={'/recipe/' + r.id} className="list-row">
                  <HomePicture small images={[r.image_url, r.cover_url]} name={r.title} label={r.title.trim().charAt(0).toUpperCase()} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span className="list-row-title">{r.title}</span>
                    {r.source && <span className="list-row-sub">{r.source}</span>}
                    <span className="list-row-sub">{r.tags.length ? r.tags.join(', ') : 'No tags yet'}</span>
                  </span>
                  <span className="list-row-chev" aria-hidden="true">›</span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
      {!loading && !failed && recipes.length === 0 && <div className="list-group home-empty">Recipes you import will show up here.</div>}
      {loading && <div style={{ display: 'flex', justifyContent: 'center', padding: 30 }}><div className="spinner" /></div>}
      {failed && <p style={{ textAlign: 'center', padding: '24px 0 0', color: 'var(--muted)', fontSize: 15 }}>These recipes could not be loaded.</p>}
      {!loading && (more || failed) && (
        <div style={{ textAlign: 'center', marginTop: 24 }}>
          <button className="btn btn-ghost" onClick={() => load(recipes.length)}>{failed ? 'Try Again' : 'Show More'}</button>
        </div>
      )}
    </div>
  )
}
