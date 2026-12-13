import { NextRequest, NextResponse } from 'next/server'
import { dbGetProjects, dbSaveProject, PROJECT_STATUSES } from '@/lib/projects'
import { RecipeProject, ProjectStatus } from '@/lib/types'

export const dynamic = 'force-dynamic'

// All projects with recipe and sub-project counts
export async function GET() {
  try { return NextResponse.json({ projects: await dbGetProjects() }) }
  catch (err: unknown) { return NextResponse.json({ error: err instanceof Error ? err.message : 'Error' }, { status: 500 }) }
}

// Create a project. If one with the same name already exists in the same place, return that one.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name) return NextResponse.json({ error: 'Give the project a name.' }, { status: 400 })
    const parentId = typeof body.parent_id === 'string' && body.parent_id ? body.parent_id : null

    const existing = (await dbGetProjects()).find(p => p.name.trim().toLowerCase() === name.toLowerCase() && (p.parent_id || null) === parentId)
    if (existing) return NextResponse.json({ project: existing, existed: true })

    const status: ProjectStatus = PROJECT_STATUSES.includes(body.status) ? body.status : 'to-try'
    const now = new Date().toISOString()
    const project: RecipeProject = {
      id: 'p-' + crypto.randomUUID().slice(0, 8),
      name,
      parent_id: parentId,
      status,
      goal: typeof body.goal === 'string' && body.goal.trim() ? body.goal.trim() : null,
      created_at: now,
      updated_at: now
    }
    return NextResponse.json({ project: await dbSaveProject(project) })
  } catch (err: unknown) { return NextResponse.json({ error: err instanceof Error ? err.message : 'Error' }, { status: 500 }) }
}
