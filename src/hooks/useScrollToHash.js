import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Scroll to the element named by the URL hash (e.g. /shop#keychains) after the
 * page mounts. React Router does not do this on cross-page navigation.
 * No-op when there is no hash.
 */
export function useScrollToHash() {
  const { hash, pathname } = useLocation()

  useEffect(() => {
    const id = hash.replace(/^#/, '')
    if (!id) return undefined
    const t = window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 120)
    return () => window.clearTimeout(t)
  }, [hash, pathname])
}
