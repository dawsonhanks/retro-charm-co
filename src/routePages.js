import { lazyPage } from './utils/lazyPage.jsx'
import { BEST_SELLER_BUNDLES, getBundlePath } from './data/bundles.js'

export const Shop = lazyPage(() => import('./pages/Shop.jsx'))
export const Create = lazyPage(() => import('./pages/Create.jsx'))
export const FindUs = lazyPage(() => import('./pages/FindUs.jsx'))
export const About = lazyPage(() => import('./pages/About.jsx'))
export const Cart = lazyPage(() => import('./pages/Cart.jsx'))
export const OrderConfirmation = lazyPage(() => import('./pages/OrderConfirmation.jsx'))
export const Shipping = lazyPage(() => import('./pages/Shipping.jsx'))
export const Returns = lazyPage(() => import('./pages/Returns.jsx'))
export const Materials = lazyPage(() => import('./pages/Materials.jsx'))
export const FaqPage = lazyPage(() => import('./pages/FaqPage.jsx'))
export const NotFound = lazyPage(() => import('./pages/NotFound.jsx'))
export const BundlePage = lazyPage(() => import('./pages/BundlePage.jsx'))

/** Lazy pages that scripts/prerender.mjs writes to static HTML, keyed by pathname. */
const PRERENDERED_PAGES = {
  '/shop': Shop,
  '/create': Create,
  '/find-us': FindUs,
  '/about': About,
  '/shipping': Shipping,
  '/returns': Returns,
  '/materials': Materials,
  '/faq': FaqPage,
  ...Object.fromEntries(BEST_SELLER_BUNDLES.map((bundle) => [getBundlePath(bundle), BundlePage])),
}

/**
 * Loads the lazy page chunk for a prerendered route (no-op for others).
 * @param {string} pathname
 * @returns {Promise<unknown>}
 */
export function preloadPrerenderedPage(pathname) {
  const page = PRERENDERED_PAGES[pathname.replace(/\/+$/, '')]
  return page ? page.preload() : Promise.resolve()
}
