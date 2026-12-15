// Asks for a name and creates an empty menu. Returns its id, or null if cancelled.
export async function promptNewMenu(): Promise<string | null> {
  const name = prompt('Menu name (e.g. Easter 2026):')
  if (!name || !name.trim()) return null
  try {
    const res = await fetch('/api/menus', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.trim(), courses: [], make_ahead: [] }) })
    const data = await res.json()
    if (res.ok && data.menu?.id) return data.menu.id
  } catch { /* shown below */ }
  alert('The menu could not be created. Please try again.')
  return null
}
