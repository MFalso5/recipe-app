import { NextRequest, NextResponse } from 'next/server'
import { dbGetRecipe, dbSaveRecipe } from '@/lib/db'
import { dbGetProject } from '@/lib/projects'

export const dynamic = 'force-dynamic'

// Add a recipe to this project, or take it out: { recipe_id, add: true | false }
// The recipe itself is never changed apart from its list of projects.
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const { recipe_id, add } = await req.json()
    if (!recipe_id) return NextResponse.json({ error: 'No recipe given.' }, { status: 400 })
    const project = await dbGetProject(params.id)
    if (!project) return NextResponse.json({ error: 'Project not found.' }, { status: 404 })
    const recipe = await dbGetRecipe(recipe_id)
    if (!recipe) return NextResponse.json({ error: 'Recipe not found.' }, { status: 404 })

    const current = Array.isArray(recipe.project_ids) ? recipe.project_ids : []
    const next = add === false ? current.filter(id => id !== project.id) : (current.includes(project.id) ? current : current.concat(project.id))
    await dbSaveRecipe({ ...recipe, project_ids: next })
    return NextResponse.json({ ok: true, project_ids: next })
  } catch (err: unknown) { return NextResponse.json({ error: err instanceof Error ? err.message : 'Error' }, { status: 500 }) }
}
