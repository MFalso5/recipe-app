import { useEffect } from 'react'

// Runs when you come back to the app (iPhone keeps a Home Screen app open in the
// background, so the page does not load again by itself).
export function useOnReturn(onReturn: () => void) {
  useEffect(() => {
    const check = () => { if (document.visibilityState === 'visible') onReturn() }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [onReturn])
}
