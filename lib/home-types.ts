import { ProjectStatus } from './types'

export interface RecentRecipe { id: string, title: string, source: string | null, image_url: string | null, cover_url: string | null }

// A recipe in the Recently Added list
export interface AddedRecipe extends RecentRecipe { tags: string[], added_at: string }

export interface HomeData {
  recipe_count: number
  collection_count: number
  review_count: number
  opened: RecentRecipe[]
  added: RecentRecipe[]
  cookbooks: { name: string, recipe_count: number, images: string[] }[]
  projects: { id: string, name: string, status: ProjectStatus, recipe_count: number, child_count: number }[]
  menus: { id: string, name: string, course_count: number }[]
}
