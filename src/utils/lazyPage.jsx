import { lazy } from 'react'

/**
 * React.lazy with a `preload()` handle. Once the chunk has loaded, the page
 * renders synchronously instead of suspending, so a prerendered route can
 * swap to the live app without flashing the Suspense fallback.
 *
 * @param {() => Promise<{ default: import('react').ComponentType<any> }>} load
 */
export function lazyPage(load) {
  let loaded = null
  let pending = null
  const preload = () => {
    pending ??= load().then((mod) => {
      loaded = mod.default
      return mod
    })
    return pending
  }
  const LazyPage = lazy(preload)

  function Page(props) {
    const Loaded = loaded
    return Loaded ? <Loaded {...props} /> : <LazyPage {...props} />
  }
  Page.preload = preload
  return Page
}
