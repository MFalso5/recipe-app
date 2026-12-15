// App navigation — shared by the top bar (desktop), the tab bar (iPhone) and the More page/menu.
// The More list holds only what is NOT already in the bar, so nothing appears twice.

export interface NavLink { href: string, label: string }

export const MAIN_NAV: NavLink[] = [
  { href: '/', label: 'Recipes' },
  { href: '/collections', label: 'Collections' },
  { href: '/projects', label: 'Projects' },
  { href: '/menus', label: 'Menus' }
]

export interface MoreGroup { title: string, links: NavLink[] }

export const MORE_GROUPS: MoreGroup[] = [
  { title: 'Import', links: [
    { href: '/import/batch', label: 'Batch Import' },
    { href: '/import/cookbook-session', label: 'Cookbook Session' }
  ] },
  { title: 'Plan and Learn', links: [
    { href: '/meal-prep-list', label: 'Meal Prep' },
    { href: '/research', label: 'Research' },
    { href: '/saved-articles', label: 'Saved Articles' }
  ] },
  { title: 'Library', links: [
    { href: '/bulk-tags', label: 'Bulk Tag Editor' },
    { href: '/settings', label: 'Settings' }
  ] }
]

export const COMING_SOON = ['Cost per Serving', 'Nutrition', 'Recipe Scaling', 'Recipe Analyzer']

// Which bar item is "current" for a page
export function activeNav(pathname: string): string | null {
  if (pathname === '/' || pathname.startsWith('/recipe/')) return '/'
  if (pathname.startsWith('/collections')) return '/collections'
  if (pathname.startsWith('/projects')) return '/projects'
  if (pathname.startsWith('/menus')) return '/menus'
  if (pathname.startsWith('/more')) return '/more'
  return null
}

// Pages that show no app bar (login, shared recipe links, print view)
export function hideNav(pathname: string): boolean {
  return pathname.startsWith('/login') || pathname.startsWith('/share/') || /^\/recipe\/[^/]+\/print/.test(pathname)
}
