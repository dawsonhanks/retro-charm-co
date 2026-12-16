/**
 * Build-time render entry used by scripts/prerender.mjs (not shipped to the browser).
 * Renders one route with the real App tree so crawlers get the same headings,
 * copy, links and PageMeta tags users see after JavaScript runs.
 */
import { prerenderToNodeStream } from 'react-dom/static'
import { StaticRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { MotionConfig } from 'framer-motion'
import App from './App.jsx'
import { CartProvider } from './context/CartContext.jsx'

/**
 * @param {string} url Route path, e.g. "/shop".
 * @returns {Promise<string>} HTML for the app subtree. React 19 emits hoistable
 *   <title>/<meta>/<link> tags in it; the prerender script moves them into <head>.
 */
export async function render(url) {
  const { prelude } = await prerenderToNodeStream(
    <HelmetProvider>
      <MotionConfig reducedMotion="user">
        <CartProvider>
          <StaticRouter location={url}>
            <App />
          </StaticRouter>
        </CartProvider>
      </MotionConfig>
    </HelmetProvider>,
    // Never outline Suspense boundaries into hidden <div>s swapped in by script:
    // crawlers without JS must see the page copy inline, not the loading fallback.
    { progressiveChunkSize: Number.POSITIVE_INFINITY },
  )

  let html = ''
  for await (const chunk of prelude) html += chunk
  return html
}
