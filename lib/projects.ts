import { neon } from '@neondatabase/serverless'
import { RecipeProject, ProjectStatus } from './types'

// Recipe Projects: a project groups versions of one dish (Cornbread) or holds other
// projects (Christmas Cookies → Sugar Cookies, Gingerbread…).
// Which recipes are in a project is stored on each recipe as `project_ids`,
// so every import path that saves a recipe can file it into projects.

const sql = neon(process.env.DATABASE_URL!)

export const PROJECT_STATUSES: ProjectStatus[] = ['to-try', 'testing', 'narrowed', 'settled']

export async function initProjectsTable() {
  await sql`CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, data JSONB NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW())`
}

export interface ProjectSummary extends RecipeProject {
  recipe_count: number
  child_count: number
}

export interface ProjectRecipeSummary {
  id: string
  title: string
  source: string | null
  made: boolean
  favorited: boolean
  made_count: number
}

export async function dbGetProjects(): Promise<ProjectSummary[]> {
  await initProjectsTable()
  const rows = await sql`
    SELECT p.data,
      (SELECT COUNT(*) FROM recipes r WHERE r.data->'project_ids' @> jsonb_build_array(p.id))::int AS recipe_count,
      (SELECT COUNT(*) FROM projects c WHERE c.data->>'parent_id' = p.id)::int AS child_count
    FROM projects p
    ORDER BY lower(p.data->>'name')`
  return rows.map((r: Record<string, unknown>) => ({
    ...(r.data as RecipeProject),
    recipe_count: Number(r.recipe_count) || 0,
    child_count: Number(r.child_count) || 0
  }))
}

export async function dbGetProject(id: string): Promise<RecipeProject | null> {
  await initProjectsTable()
  const rows = await sql`SELECT data FROM projects WHERE id = ${id}`
  return rows[0] ? (rows[0].data as RecipeProject) : null
}

export async function dbSaveProject(project: RecipeProject): Promise<RecipeProject> {
  await initProjectsTable()
  await sql`
    INSERT INTO projects (id, data, updated_at) VALUES (${project.id}, ${JSON.stringify(project)}, NOW())
    ON CONFLICT (id) DO UPDATE SET data = ${JSON.stringify(project)}, updated_at = NOW()`
  return project
}

export async function dbGetProjectRecipes(id: string): Promise<ProjectRecipeSummary[]> {
  await initProjectsTable()
  const rows = await sql`
    SELECT id, data->>'title' AS title, data->>'source' AS source,
      COALESCE((data->>'made')::boolean, false) AS made,
      COALESCE((data->>'favorited')::boolean, false) AS favorited,
      COALESCE(jsonb_array_length(CASE WHEN jsonb_typeof(data->'made_log') = 'array' THEN data->'made_log' ELSE '[]'::jsonb END), 0) AS made_count
    FROM recipes
    WHERE data->'project_ids' @> jsonb_build_array(${id}::text)
    ORDER BY lower(data->>'title')`
  return rows.map((r: Record<string, unknown>) => ({
    id: String(r.id),
    title: String(r.title || 'Untitled'),
    source: (r.source as string) || null,
    made: !!r.made,
    favorited: !!r.favorited,
    made_count: Number(r.made_count) || 0
  }))
}

// Delete a project (only when nothing is inside it) and take it off every recipe
export async function dbDeleteProject(id: string): Promise<{ ok: boolean, message?: string }> {
  await initProjectsTable()
  const kids = await sql`SELECT COUNT(*)::int AS n FROM projects WHERE data->>'parent_id' = ${id}`
  if (Number(kids[0]?.n) > 0) return { ok: false, message: 'Move or delete the projects inside it first.' }
  await sql`
    UPDATE recipes SET data = jsonb_set(data, '{project_ids}', (data->'project_ids') - ${id}::text), updated_at = NOW()
    WHERE data->'project_ids' @> jsonb_build_array(${id}::text)`
  await sql`DELETE FROM projects WHERE id = ${id}`
  return { ok: true }
}

// Quick title search for adding library recipes to a project (never loads the whole library)
export async function dbSearchRecipeTitles(q: string): Promise<{ id: string, title: string, source: string | null }[]> {
  const term = '%' + q.trim().replace(/[%_]/g, '') + '%'
  const rows = await sql`
    SELECT id, data->>'title' AS title, data->>'source' AS source FROM recipes
    WHERE data->>'title' ILIKE ${term} OR data->>'source' ILIKE ${term}
    ORDER BY lower(data->>'title') LIMIT 25`
  return rows.map((r: Record<string, unknown>) => ({ id: String(r.id), title: String(r.title || 'Untitled'), source: (r.source as string) || null }))
}
