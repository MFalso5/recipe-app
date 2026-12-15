// Page numbers are stored as "p. 182", but some were typed as just "182".
// Shows either one with a single "p." in front.
export function pageLabel(page: string | number | null | undefined): string {
  const v = String(page ?? '').trim()
  return !v || /^p/i.test(v) ? v : 'p. ' + v
}
