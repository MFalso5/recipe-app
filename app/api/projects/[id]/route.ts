import { NextRequest, NextResponse } from 'next/server'
import { dbGetProject, dbGetProjects, dbSaveProject, dbGetProjectRecipes, dbDeleteProject, PROJECT_STATUSES } from '@/lib/projects'
import { RecipeProject } from '@/lib/types'

export const dynamic = 'force-dynamic'

// One project: its details, the projects inside it, its parent, and its recipes
export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  try {
    const project = await dbGetProject(params.id)
    if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const all = await dbGetProjects()
    const children = all.filter(p => p.parent_id === project.id)
    const parent = project.parent_id ? all.find(p => p.id === project.parent_id) || null : null
    const recipes = await dbGetProjectRecipes(project.id)
    return NextResponse.json({ project, parent, children, recipes })
  } catch (err: unknown) { return NextResponse.json({ error: err instanceof Error ? err.message : 'Error' }, { status: 500 }) }
}

// Rename, change status, goal, or move into another project
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const existing = await dbGetProject(params.id)
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const body = await req.json()
    const updated: RecipeProject = { ...existing, updated_at: new Date().toISOString() }
    if (typeof body.name === 'string' && body.name.trim()) updated.name = body.name.trim()
    if (PROJECT_STATUSES.includes(body.status)) updated.status = body.status
    if (typeof body.goal === 'string') updated.goal = body.goal.trim() || null
    if ('parent_id' in body) {
      const pid = typeof body.parent_id === 'string' && body.parent_id ? body.parent_id : null
      if (pid === existing.id) return NextResponse.json({ error: 'A project cannot go inside itself.' }, { status: 400 })
      // Don't allow moving a project inside one of its own sub-projects
      const all = await dbGetProjects()
      let cursor = pid
      while (cursor) {
        if (cursor === existing.id) return NextResponse.json({ error: 'A project cannot go inside one of its own projects.' }, { status: 400 })
        cursor = all.find(p => p.id === cursor)?.parent_id || null
      }
      updated.parent_id = pid
    }
    return NextResponse.json({ project: await dbSaveProject(updated) })
  } catch (err: unknown) { return NextResponse.json({ error: err instanceof Error ? err.message : 'Error' }, { status: 500 }) }
}

// Delete a project (recipes are kept — they are only taken out of the project)
export async function DELETE(_: NextRequest, { params }: { params: { id: string } }) {
  try {
    const result = await dbDeleteProject(params.id)
    if (!result.ok) return NextResponse.json({ error: result.message }, { status: 400 })
    return NextResponse.json({ ok: true })
  } catch (err: unknown) { return NextResponse.json({ error: err instanceof Error ? err.message : 'Error' }, { status: 500 }) }
}
