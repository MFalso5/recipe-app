// Cookbook Session storage.
// 1. While the app is open, the session lives here (not in the page), so changing screens
//    loses nothing and a page that is still being read finishes in the background.
// 2. Every change is also written to the device (IndexedDB), photos included, so the session
//    survives closing the app. It is removed once everything in it is saved or deleted.
import { useCallback, useSyncExternalStore } from 'react'
import { Recipe } from '@/lib/types'

export interface StagedPage { id: string, file: File, preview: string }

export interface StagedGroup {
  id: string
  pages: StagedPage[]
  status: 'pending' | 'parsing' | 'error'
  error: string | null
}

export interface QueueItem {
  id: string
  pages: StagedPage[]
  status: 'parsing' | 'review' | 'saving' | 'saved' | 'error'
  recipe: Partial<Recipe> | null
  error: string | null
}

export interface SessionState {
  sessionId: string
  step: 'setup' | 'import'
  title: string
  author: string
  pubYear: string
  stagedPages: StagedPage[]
  selectedPageIds: string[]
  stagedGroups: StagedGroup[]
  queue: QueueItem[]
  activeId: string | null
  loaded: boolean
  saveStatus: 'idle' | 'saved' | 'error'
}

// What is written to the device. Photos are stored separately, once each.
interface SessionRecord {
  id: string
  updatedAt: number
  title: string
  author: string
  pubYear: string
  pageIds: string[]
  groups: { id: string, pageIds: string[], error: string | null }[]
  items: { id: string, pageIds: string[], recipe: Partial<Recipe> }[]
}
interface PhotoRecord { id: string, name: string, type: string, data: ArrayBuffer }

export interface SessionSummary { id: string, title: string, pages: number, recipes: number }

const blank = (): SessionState => ({
  sessionId: '', step: 'setup', title: '', author: '', pubYear: '',
  stagedPages: [], selectedPageIds: [], stagedGroups: [], queue: [], activeId: null,
  loaded: false, saveStatus: 'idle'
})
const newSessionId = () => 'session-' + Date.now()

const serverState = blank()
let state = blank()
const listeners = new Set<() => void>()

function patch(p: Partial<SessionState>, save = true) {
  state = { ...state, ...p }
  listeners.forEach(l => l())
  if (save && state.loaded) scheduleSave()
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

// Same shape as useState, but the value outlives the page.
export function useSession<K extends keyof SessionState>(key: K) {
  const value = useSyncExternalStore(subscribe, () => state[key], () => serverState[key])
  const set = useCallback((next: SessionState[K] | ((prev: SessionState[K]) => SessionState[K])) => {
    const v = typeof next === 'function' ? (next as (prev: SessionState[K]) => SessionState[K])(state[key]) : next
    patch({ [key]: v } as unknown as Partial<SessionState>)
  }, [key])
  return [value, set] as const
}

export const isBusy = () =>
  state.queue.some(i => i.status === 'parsing' || i.status === 'saving') || state.stagedGroups.some(g => g.status === 'parsing')

// ── Device storage ──────────────────────────────────────────────────────────

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('recipe-collector', 1)
      req.onupgradeneeded = () => {
        req.result.createObjectStore('sessions', { keyPath: 'id' })
        req.result.createObjectStore('photos', { keyPath: 'id' })
      }
      req.onsuccess = () => {
        req.result.onclose = () => { dbPromise = null }
        resolve(req.result)
      }
      req.onerror = () => reject(req.error)
    })
    dbPromise.catch(() => { dbPromise = null })
  }
  return dbPromise
}

// Runs one all-or-nothing transaction. Retries once, because iPhones can drop the
// storage connection while the app is in the background.
async function tx<T>(mode: IDBTransactionMode, work: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  const attempt = async () => {
    const db = await openDb()
    return new Promise<T | undefined>((resolve, reject) => {
      const t = db.transaction(['sessions', 'photos'], mode)
      const req = work(t)
      t.oncomplete = () => resolve(req ? req.result : undefined)
      t.onabort = () => reject(t.error)
      t.onerror = () => reject(t.error)
    })
  }
  try { return await attempt() } catch {
    dbPromise = null
    return attempt()
  }
}

function toRecord(s: SessionState): { record: SessionRecord, photos: Map<string, StagedPage> } {
  const photos = new Map<string, StagedPage>()
  const ids = (pages: StagedPage[]) => pages.map(p => { photos.set(p.id, p); return p.id })
  const groups = s.stagedGroups.map(g => ({ id: g.id, pageIds: ids(g.pages), error: g.error }))
  const pageIds = ids(s.stagedPages)
  // Anything holding a recipe that isn't in the library yet comes back as "Ready to review"
  const items = s.queue.filter(i => i.recipe && i.status !== 'saved')
    .map(i => ({ id: i.id, pageIds: ids(i.pages), recipe: i.recipe as Partial<Recipe> }))
  // Pages being read, or that failed, come back as staged pages
  s.queue.filter(i => !i.recipe).forEach(i => i.pages.forEach(p => {
    if (!photos.has(p.id)) { photos.set(p.id, p); pageIds.push(p.id) }
  }))
  return {
    photos,
    record: { id: s.sessionId, updatedAt: Date.now(), title: s.title, author: s.author, pubYear: s.pubYear, pageIds, groups, items }
  }
}

const isEmpty = (r: SessionRecord) => !r.pageIds.length && !r.groups.length && !r.items.length

let storedPhotoIds = new Set<string>() // photos of the open session already on the device
let dirty = false
let saving: Promise<void> | null = null

function scheduleSave() {
  if (!state.sessionId) return
  dirty = true
  if (!saving) saving = saveLoop()
}

async function saveLoop() {
  while (dirty) {
    dirty = false
    let status: SessionState['saveStatus']
    try { status = await saveNow() } catch (err) {
      console.error('Could not keep the session on this device:', err)
      status = 'error'
    }
    if (state.saveStatus !== status) patch({ saveStatus: status }, false)
  }
  saving = null
}

async function saveNow(): Promise<SessionState['saveStatus']> {
  const { record, photos } = toRecord(state)
  for (const page of Array.from(photos.values())) {
    if (storedPhotoIds.has(page.id)) continue
    const photo: PhotoRecord = { id: page.id, name: page.file.name, type: page.file.type, data: await page.file.arrayBuffer() }
    await tx('readwrite', t => { t.objectStore('photos').put(photo) })
    storedPhotoIds.add(page.id)
  }
  const unused = Array.from(storedPhotoIds).filter(id => !photos.has(id))
  await tx('readwrite', t => {
    if (isEmpty(record)) t.objectStore('sessions').delete(record.id)
    else t.objectStore('sessions').put(record)
    unused.forEach(id => t.objectStore('photos').delete(id))
  })
  unused.forEach(id => storedPhotoIds.delete(id))
  return isEmpty(record) ? 'idle' : 'saved'
}

// Waits for the latest changes to be on the device. False = they could not be written.
async function flush(): Promise<boolean> {
  scheduleSave()
  while (saving) await saving
  return state.saveStatus !== 'error'
}

async function allRecords(): Promise<SessionRecord[]> {
  const rows = await tx<SessionRecord[]>('readonly', t => t.objectStore('sessions').getAll() as IDBRequest<SessionRecord[]>)
  return (rows || []).sort((a, b) => b.updatedAt - a.updatedAt)
}

function closeCurrent() {
  toRecord(state).photos.forEach(p => URL.revokeObjectURL(p.preview))
  storedPhotoIds = new Set()
}

async function openRecord(r: SessionRecord) {
  const pages = new Map<string, StagedPage>()
  const wanted = new Set([...r.pageIds, ...r.groups.flatMap(g => g.pageIds), ...r.items.flatMap(i => i.pageIds)])
  for (const id of Array.from(wanted)) {
    const photo = await tx<PhotoRecord | undefined>('readonly', t => t.objectStore('photos').get(id) as IDBRequest<PhotoRecord | undefined>)
    if (!photo) continue
    const file = new File([photo.data], photo.name, { type: photo.type })
    pages.set(id, { id, file, preview: URL.createObjectURL(file) })
  }
  const find = (ids: string[]) => ids.map(id => pages.get(id)).filter((p): p is StagedPage => !!p)
  closeCurrent()
  storedPhotoIds = new Set(Array.from(pages.keys()))
  patch({
    ...blank(), loaded: true, saveStatus: 'saved', step: 'import',
    sessionId: r.id, title: r.title, author: r.author, pubYear: r.pubYear,
    stagedPages: find(r.pageIds),
    stagedGroups: r.groups.map(g => ({ id: g.id, pages: find(g.pageIds), status: g.error ? 'error' as const : 'pending' as const, error: g.error })),
    queue: r.items.map(i => ({ id: i.id, pages: find(i.pageIds), status: 'review' as const, recipe: i.recipe, error: null }))
  }, false)
}

// ── Used by the page ────────────────────────────────────────────────────────

let loading: Promise<void> | null = null

// First visit since the app was opened: bring back the most recent unfinished session.
export function loadLastSession(): Promise<void> {
  if (!loading) {
    loading = (async () => {
      try {
        const [latest] = await allRecords()
        if (latest) await openRecord(latest)
      } catch (err) { console.error('Could not read saved sessions:', err) }
      if (!state.loaded) patch({ loaded: true, sessionId: newSessionId() }, false)
    })()
  }
  return loading
}

export async function otherSessions(): Promise<SessionSummary[]> {
  try {
    return (await allRecords()).filter(r => r.id !== state.sessionId).map(r => ({
      id: r.id, title: r.title,
      pages: r.pageIds.length + r.groups.reduce((n, g) => n + g.pageIds.length, 0),
      recipes: r.items.length
    }))
  } catch { return [] }
}

// Puts the open session aside (it stays on the device) and shows the setup screen.
export async function startNewSession(): Promise<boolean> {
  if (isBusy() || !(await flush())) return false
  closeCurrent()
  patch({ ...blank(), loaded: true, sessionId: newSessionId() }, false)
  return true
}

export async function openSession(id: string): Promise<boolean> {
  if (isBusy() || !(await flush())) return false
  const record = (await allRecords()).find(r => r.id === id)
  if (!record) return false
  await openRecord(record)
  return true
}

export async function deleteSession(id: string) {
  const record = (await allRecords()).find(r => r.id === id)
  if (!record) return
  await tx('readwrite', t => {
    t.objectStore('sessions').delete(id)
    const ids = [...record.pageIds, ...record.groups.flatMap(g => g.pageIds), ...record.items.flatMap(i => i.pageIds)]
    ids.forEach(p => t.objectStore('photos').delete(p))
  })
}

export interface DraftItem { id: string, recipe: Partial<Recipe>, cookbookTitle?: string, cookbookAuthor?: string }

// Opens a "Save draft" from the library. True only once it is safely on this device,
// so the caller knows the library's copy can be removed.
export async function openDraft(draftId: string, items: DraftItem[]): Promise<boolean> {
  if (state.sessionId !== draftId) {
    const mine = (await allRecords()).some(r => r.id === draftId)
    if (!(mine ? await openSession(draftId) : await startNewSession())) return false
  }
  const have = new Set(state.queue.map(i => i.id))
  const added = items.filter(i => !have.has(i.id))
    .map(i => ({ id: i.id, pages: [], status: 'review' as const, recipe: i.recipe, error: null }))
  patch({
    step: 'import',
    title: state.title || items[0]?.cookbookTitle || '',
    author: state.author || items[0]?.cookbookAuthor || '',
    queue: [...state.queue, ...added],
    activeId: added[0]?.id || state.activeId
  })
  return flush()
}
