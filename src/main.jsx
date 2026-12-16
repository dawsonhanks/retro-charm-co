import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { MotionConfig } from 'framer-motion'
import './index.css'
import App from './App.jsx'
import { CartProvider } from './context/CartContext.jsx'
import { preloadPrerenderedPage } from './routePages.js'

// A page chunk can 404 if the browser has an older build loaded and a new
// deploy has since replaced the hashed asset files (e.g. someone had the
// site open across a deploy, then clicked into a lazy-loaded route). Vite's
// dynamic-import wrapper emits this event when that happens; without this
// handler the failed import throws with nothing to catch it this early,
// leaving a blank page. Reload once to pick up the current build; the guard
// avoids a reload loop if the site is genuinely broken.
window.addEventListener('vite:preloadError', () => {
  const key = 'rcw-preload-reload-attempted'
  if (!window.sessionStorage.getItem(key)) {
    window.sessionStorage.setItem(key, '1')
    window.location.reload()
  }
})

// Prerendered routes (scripts/prerender.mjs) ship static <title>, <meta> and
// canonical tags marked data-prerender for crawlers that do not run JS. PageMeta
// renders its own via React 19 head hoisting, so drop the static copies first;
// otherwise the page would end up with two canonicals and two titles.
for (const el of document.head.querySelectorAll('[data-prerender]')) el.remove()

const rootEl = document.getElementById('root')

function mount() {
  createRoot(rootEl).render(
    <StrictMode>
      <HelmetProvider>
        <MotionConfig reducedMotion="user">
          <CartProvider>
            <BrowserRouter>
              <App />
            </BrowserRouter>
          </CartProvider>
        </MotionConfig>
      </HelmetProvider>
    </StrictMode>,
  )
}

// When the HTML already holds the prerendered page, load that route's chunk
// before mounting so React swaps straight to the live page instead of
// flashing the "Loading your page…" fallback over real content.
if (rootEl.hasChildNodes()) {
  preloadPrerenderedPage(window.location.pathname).catch(() => {}).finally(mount)
} else {
  mount()
}
