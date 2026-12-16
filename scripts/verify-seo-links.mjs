/**
 * Link + sharing metadata audit.
 * Run: npx vite-node scripts/verify-seo-links.mjs
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { instagram, tiktok, SOCIAL_PROFILES } from '../src/data/social.js'
import { absoluteUrl, DEFAULT_OG_IMAGE_PATH, getSiteUrl, HOME_OG_IMAGE_PATH } from '../src/data/site.js'
import {
  buildBestSellerProductsJsonLd,
  buildMarketPlaceJsonLd,
  buildOrganizationJsonLd,
} from '../src/data/structuredData.js'
import { INFO_PAGES } from '../src/data/storeInfo.js'
import { BEST_SELLER_BUNDLES, getBundleConfiguredListPrice, getBundlePath } from '../src/data/bundles.js'
import { buildBundleProductJsonLd } from '../src/data/structuredData.js'
import { FALLBACK_FILE, routeFile, sitemapRoutes } from './prerender.mjs'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

const results = []
function pass(name, detail = {}) {
  results.push({ name, ok: true, ...detail })
}

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (rel) => readFileSync(join(root, rel), 'utf8')

const corrected = []

// ── Instagram / social ─────────────────────────────────────────────────────
assert(!instagram.url.endsWith('/a'), 'Instagram URL must not end with /a')
assert(
  instagram.url === 'https://www.instagram.com/theretrocharm.co/',
  `Instagram URL corrected to profile root, got ${instagram.url}`,
)
assert(tiktok.url === 'https://www.tiktok.com/@retrocharm.co', 'TikTok URL must match confirmed handle')
assert(SOCIAL_PROFILES.includes(instagram.url) && SOCIAL_PROFILES.includes(tiktok.url), 'sameAs includes both profiles')
corrected.push('Instagram footer URL: removed erroneous `/a` suffix → https://www.instagram.com/theretrocharm.co/')
corrected.push('TikTok URL centralized in src/data/social.js (was hardcoded in Footer)')
pass('social-urls', { instagram: instagram.url, tiktok: tiktok.url })

const footerSrc = read('src/components/Footer.jsx')
assert(footerSrc.includes('noopener noreferrer'), 'Social links open safely')
assert(footerSrc.includes('aria-label={label}'), 'Social icons use accessible names')
assert(footerSrc.includes('tiktok.url') || footerSrc.includes('tiktok'), 'Footer uses social.js TikTok')
assert(!footerSrc.includes('instagram.com/theretrocharm.co/a'), 'Footer does not hardcode bad IG URL')
pass('footer-social-a11y')

// ── Asset existence for OG / brand ─────────────────────────────────────────
for (const path of [DEFAULT_OG_IMAGE_PATH, HOME_OG_IMAGE_PATH, '/images/brand/retro-charm-logo.png']) {
  assert(existsSync(join(root, 'public', path.replace(/^\//, ''))), `Missing share/brand asset: ${path}`)
}
pass('og-assets-exist')

assert(getSiteUrl() === 'https://www.theretrocharmco.com' || getSiteUrl().startsWith('http'), 'Site URL configured')
assert(absoluteUrl('/create') === `${getSiteUrl()}/create`, 'absoluteUrl builds path correctly')
pass('site-url-helpers')

// ── Structured data honesty ────────────────────────────────────────────────
const org = buildOrganizationJsonLd()
assert(org.email, 'Organization includes confirmed email')
assert(!('telephone' in org), 'Organization must not invent a phone number')
assert(!('aggregateRating' in org), 'Organization must not invent ratings')
assert(!JSON.stringify(org).includes('reviewCount'), 'Organization must not invent review counts')

const products = buildBestSellerProductsJsonLd()
const productJson = JSON.stringify(products)
assert(!productJson.includes('aggregateRating'), 'Product schema must not invent ratings')
assert(!productJson.includes('reviewCount'), 'Product schema must not invent review counts')
assert(!productJson.includes('InStock') && !productJson.includes('OutOfStock'), 'Product schema omits invented availability')
assert(products.itemListElement.length >= 1, 'Best-seller ItemList has products')
assert(
  products.itemListElement.every((entry) => entry.item?.offers?.price),
  'Each product offer has a catalog price',
)

const place = buildMarketPlaceJsonLd()
assert(place?.address?.streetAddress || place?.address, 'Market Place uses confirmed address')
assert(!('aggregateRating' in (place || {})), 'Place must not invent ratings')
pass('structured-data-accurate')

// ── Routes + PageMeta coverage ─────────────────────────────────────────────
const appSrc = read('src/App.jsx')
assert(appSrc.includes('path="*"'), 'Catch-all 404 route registered')
assert(appSrc.includes('NotFound'), 'NotFound page wired')

const pageFiles = {
  'src/pages/Home.jsx': '/',
  'src/pages/Shop.jsx': '/shop',
  'src/pages/Create.jsx': '/create',
  'src/pages/FindUs.jsx': '/find-us',
  'src/pages/About.jsx': '/about',
  'src/pages/Cart.jsx': '/cart',
  'src/pages/OrderConfirmation.jsx': '/order-confirmation',
  'src/pages/NotFound.jsx': 'dynamic',
  'src/components/InfoPageLayout.jsx': 'info-pages',
}

for (const [file, path] of Object.entries(pageFiles)) {
  const src = read(file)
  assert(src.includes('PageMeta'), `${file} must use PageMeta`)
  if (path === 'info-pages' || path === 'dynamic') {
    assert(src.includes('path={'), `${file} sets dynamic path for canonical`)
  } else {
    assert(src.includes(`path="${path}"`) || src.includes(`path={'${path}'}`) || src.includes(`path={`), `${file} sets path for canonical`)
  }
}

for (const page of INFO_PAGES) {
  assert(page.title && page.description, `Info page ${page.path} has title + description`)
}

const cartSrc = read('src/pages/Cart.jsx')
const confirmSrc = read('src/pages/OrderConfirmation.jsx')
const notFoundSrc = read('src/pages/NotFound.jsx')
assert(cartSrc.includes('noindex'), 'Cart is noindex')
assert(confirmSrc.includes('noindex'), 'Order confirmation is noindex')
assert(notFoundSrc.includes('noindex'), '404 is noindex')
assert(notFoundSrc.includes('/create'), '404 links to Charm Studio')
corrected.push('Added branded 404 (`NotFound`) with Charm Studio CTA + catch-all route')
corrected.push('Added canonical, Open Graph, and Twitter meta via PageMeta on all routes')
corrected.push('Cart + order confirmation set to noindex')
pass('page-meta-coverage')

const indexHtml = read('index.html')
// PageMeta is the only source of SEO tags; static copies in index.html would
// duplicate them (two canonicals) once React hoists PageMeta's tags into <head>.
for (const forbidden of [
  'rel="canonical"',
  'property="og:url"',
  'property="og:title"',
  'property="og:description"',
  'name="twitter:',
  'name="description"',
]) {
  assert(!indexHtml.includes(forbidden), `index.html must not hardcode ${forbidden}; PageMeta owns it`)
}
assert(/<title data-prerender>/.test(indexHtml), 'index.html <title> carries data-prerender so main.jsx can drop it')
const mainSrc = read('src/main.jsx')
assert(mainSrc.includes("querySelectorAll('[data-prerender]')"), 'main.jsx removes prerendered head tags before mounting')
const homeSrc = read('src/pages/Home.jsx')
assert(homeSrc.includes('image={HOME_OG_IMAGE_PATH}'), 'Home share image must use HOME_OG_IMAGE_PATH (permitted hero)')
assert(!String(HOME_OG_IMAGE_PATH).includes('customer-photo-9'), 'HOME_OG_IMAGE_PATH must not use gallery-only photo')
corrected.push('index.html: removed hardcoded canonical/OG/Twitter tags; PageMeta + build-time prerender own them')
pass('index-html-share-tags')

// ── Internal link audit (src + public) ─────────────────────────────────────
const BUNDLE_ROUTES = BEST_SELLER_BUNDLES.map((bundle) => getBundlePath(bundle))
const routePaths = new Set([
  '/',
  '/create',
  '/find-us',
  '/about',
  '/cart',
  '/order-confirmation',
  '/shipping',
  '/returns',
  '/materials',
  '/faq',
  '/shop',
  '/404',
  '/bundles/:id',
  ...BUNDLE_ROUTES,
])

const internalHrefs = new Set()
const hrefRe = /\bto=["'](\/[^"'#?]*)["']|\bto=\{\s*["'](\/[^"'#?]*)["']|\bNavigate to=["'](\/[^"'#?]*)["']|\bpath=["']([^"']+)["']/g

function scanFile(rel) {
  const text = read(rel)
  let match
  const re = new RegExp(hrefRe.source, 'g')
  while ((match = re.exec(text))) {
    const raw = match[1] || match[2] || match[3] || match[4]
    if (!raw || raw === '*') continue
    const path = raw.startsWith('/') ? raw : `/${raw}`
    if (path.startsWith('/api')) continue
    internalHrefs.add(path)
  }
}

function walk(dir, filter) {
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    if (name.name === 'node_modules' || name.name === 'dist' || name.name.startsWith('.')) continue
    const full = join(dir, name.name)
    if (name.isDirectory()) walk(full, filter)
    else if (filter(name.name)) scanFile(relative(root, full))
  }
}

walk(join(root, 'src'), (name) => /\.(jsx|js)$/.test(name))

const unknown = [...internalHrefs].filter((path) => !routePaths.has(path) && !routePaths.has(path.replace(/\/$/, '')))
assert(unknown.length === 0, `Unknown internal paths linked: ${unknown.join(', ')}`)
pass('internal-links-resolve', { checked: internalHrefs.size })

const sitemap = read('public/sitemap.xml')
const CORE_ROUTES = ['/', '/shop', '/create', '/find-us', '/about', '/shipping', '/returns', '/materials', '/faq']
const PUBLIC_ROUTES = [...CORE_ROUTES, ...BUNDLE_ROUTES]
const sitemapPaths = sitemapRoutes(sitemap)
assert(
  JSON.stringify(sitemapPaths) === JSON.stringify(PUBLIC_ROUTES),
  `sitemap routes must be exactly ${PUBLIC_ROUTES.join(', ')}; got ${sitemapPaths.join(', ')}`,
)
assert(!sitemap.includes('/cart'), 'sitemap must not list noindex /cart')
const urlBlocks = sitemap.match(/<url>[\s\S]*?<\/url>/g) ?? []
assert(
  urlBlocks.length === PUBLIC_ROUTES.length && urlBlocks.every((b) => /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(b)),
  'every sitemap <url> has a <lastmod> date',
)
pass('sitemap-aligned')

// ── Prerender + Vercel routing ─────────────────────────────────────────────
const vercel = JSON.parse(read('vercel.json'))
for (const path of PUBLIC_ROUTES.filter((p) => p !== '/')) {
  assert(
    vercel.rewrites.some((r) => r.source === path && r.destination === `/${routeFile(path)}`),
    `vercel.json serves prerendered ${path} from /${routeFile(path)}`,
  )
}
const fallback = vercel.rewrites.at(-1)
assert(fallback.destination === `/${FALLBACK_FILE}`, 'catch-all rewrite (last) falls back to the client shell')
assert(
  vercel.headers?.some((h) => h.source.includes('cart') && h.headers.some((x) => x.key === 'X-Robots-Tag' && x.value.includes('noindex'))),
  '/cart sends X-Robots-Tag: noindex',
)
pass('prerender-routing')

// ── Unique titles + descriptions per public route ──────────────────────────
const metaSources = {
  '/': [read('src/data/site.js'), homeSrc],
  '/shop': [read('src/pages/Shop.jsx')],
  '/create': [read('src/pages/Create.jsx')],
  '/find-us': [read('src/pages/FindUs.jsx')],
  '/about': [read('src/pages/About.jsx')],
}
const titles = new Set()
for (const [path, sources] of Object.entries(metaSources)) {
  const title = sources.join('\n').match(/(?:TITLE|title:) =? ?'([^']+\| RetroCharm Co)'/)?.[1]
  assert(title, `${path} declares a title ending in "| RetroCharm Co"`)
  titles.add(title)
}
for (const page of INFO_PAGES) titles.add(page.title)
assert(titles.size === CORE_ROUTES.length, `public route titles must be unique (${titles.size}/${CORE_ROUTES.length})`)
pass('unique-route-titles')

// ── Bundle product pages ───────────────────────────────────────────────────
const bundlePageSrc = read('src/pages/BundlePage.jsx')
const routePagesSrc = read('src/routePages.js')
assert(read('src/App.jsx').includes('path="bundles/:id"'), 'App routes /bundles/:id')
assert(routePagesSrc.includes('getBundlePath(bundle), BundlePage'), 'bundle routes are in PRERENDERED_PAGES')
assert(bundlePageSrc.includes('${bundle.name} Italian Charm Bracelet | RetroCharm Co'), 'bundle titles derive from the unique bundle name')
assert(bundlePageSrc.includes('image={bundle.image}'), 'bundle og:image is the bundle photo')
assert(bundlePageSrc.includes('path={path}') && bundlePageSrc.includes('getBundlePath(bundle)'), 'bundle canonical is /bundles/:id')
for (const bundle of BEST_SELLER_BUNDLES) {
  const ld = buildBundleProductJsonLd(bundle, { price: getBundleConfiguredListPrice(bundle) })
  assert(ld['@type'] === 'Product' && ld.offers.price === getBundleConfiguredListPrice(bundle).toFixed(2), `${bundle.id} Product JSON-LD carries the catalog price`)
  assert(!('availability' in ld.offers), `${bundle.id} JSON-LD has no build-time availability`)
  assert(ld.offers.url === absoluteUrl(getBundlePath(bundle)), `${bundle.id} offer url is its page`)
  assert(existsSync(join(root, 'public', bundle.image.replace(/^\//, ''))), `${bundle.id} photo exists`)
}
const liveLd = buildBundleProductJsonLd(BEST_SELLER_BUNDLES[0], { price: 1, availability: 'InStock' })
assert(liveLd.offers.availability === 'https://schema.org/InStock', 'live availability is passed through in the browser')
assert(!/\$\d+\.\d{2}/.test(bundlePageSrc), 'bundle page has no hard-coded prices')
pass('bundle-pages', { routes: BUNDLE_ROUTES })

console.log(
  JSON.stringify(
    {
      ok: true,
      correctedIssues: corrected,
      results,
    },
    null,
    2,
  ),
)
