// Labels and colors for project status, shared by the project screens (safe to use in the browser)
import { ProjectStatus } from './types'

export const STATUS_INFO: Record<ProjectStatus, { label: string, bg: string, color: string }> = {
  'to-try':   { label: 'To try',   bg: '#F1F5F9', color: '#475569' },
  'testing':  { label: 'Testing',  bg: '#FEF3C7', color: '#92400E' },
  'narrowed': { label: 'Narrowed', bg: '#DBEAFE', color: '#1E3A8A' },
  'settled':  { label: 'Settled',  bg: '#DCFCE7', color: '#166534' }
}

export const STATUS_ORDER: ProjectStatus[] = ['to-try', 'testing', 'narrowed', 'settled']

export interface ProjectListItem {
  id: string
  name: string
  parent_id: string | null
  status: ProjectStatus
  goal: string | null
  recipe_count: number
  child_count: number
}

// Projects in display order: each top-level project followed by the projects inside it, with depth for indenting
export function nestProjects(list: ProjectListItem[]): { p: ProjectListItem, depth: number }[] {
  const out: { p: ProjectListItem, depth: number }[] = []
  const ids = new Set(list.map(p => p.id))
  const byParent = (pid: string | null) => list
    .filter(p => (p.parent_id && ids.has(p.parent_id) ? p.parent_id : null) === pid)
    .sort((a, b) => a.name.localeCompare(b.name))
  const walk = (pid: string | null, depth: number) => {
    byParent(pid).forEach(p => { out.push({ p, depth }); if (depth < 6) walk(p.id, depth + 1) })
  }
  walk(null, 0)
  return out
}
