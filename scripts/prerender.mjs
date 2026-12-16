/**
 * Post-build prerender: writes static HTML for every route in public/sitemap.xml
 * so crawlers get each page's own title, description, canonical, Open Graph,
 * JSON-LD and visible copy without running JavaScript.
 *
 * Run after both builds (see "build" in package.json):
 *   vite build                                            -> dist/ (client + manifest)
 *   vite build --ssr src/entry-server.jsx --outDir dist-ssr -> render(url)
 *
 * Output:
 *   dist/index.html          prerendered "/"
 *   dist/<route>.html        prerendered routes, served via vercel.json rewrites
 *                            (nested routes nest: /bundles/two-tone -> dist/bundles/two-tone.html)
 *   dist/spa-fallback.html   the empty client shell for every other path
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

process.env.NODE_ENV ??= 'production'

const root = fileURLToPath(new URL('..', import.meta.url))
const dist = join(root, 'dist')
const ssrDir = join(root, 'dist-ssr')

export const FALLBACK_FILE = 'spa-fallback.html'

/** @param {string} route */
export function routeFile(route) {
  return route === '/' ? 'index.html' : `${route.slice(1)}.html`
}

/** Pathnames from public/sitemap.xml, in order. */
export function sitemapRoutes(xml = readFileSync(join(root, 'public/sitemap.xml'), 'utf8')) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1].trim()).pathname)
}

/** Maps a route to the source file of its page component, for the client manifest. */
const PAGE_SOURCES = {
  '/': 'src/pages/Home.jsx',
  '/shop': 'src/pages/Shop.jsx',
  '/create': 'src/pages/Create.jsx',
  '/find-us': 'src/pages/FindUs.jsx',
  '/about': 'src/pages/About.jsx',
  '/shipping': 'src/pages/Shipping.jsx',
  '/returns': 'src/pages/Returns.jsx',
  '/materials': 'src/pages/Materials.jsx',
  '/faq': 'src/pages/FaqPage.jsx',
}

/** @param {string} route */
function pageSourceFor(route) {
  if (route.startsWith('/bundles/')) return 'src/pages/BundlePage.jsx'
  return PAGE_SOURCES[route]
}

const HOISTABLE = /^(?:<link\b[^>]*>|<meta\b[^>]*>|<title\b[^>]*>[\s\S]*?<\/title>)/

/**
 * React 19 emits hoistable <title>/<meta>/<link> tags at the start of a
 * non-document render. Split those off so they can go in <head>.
 * @param {string} html
 */
function splitHoisted(html) {
  const tags = []
  let rest = html
  let match
  while ((match = HOISTABLE.exec(rest))) {
    tags.push(match[0])
    rest = rest.slice(match[0].length)
  }
  return { tags, body: rest }
}

const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`, 'i'))?.[1] ?? null

/** Collects JS files a manifest entry needs: its own file plus static imports. */
function chunkFiles(manifest, key, seen = new Set()) {
  const entry = manifest[key]
  if (!entry || seen.has(key)) return []
  seen.add(key)
  return [entry.file, ...(entry.imports ?? []).flatMap((dep) => chunkFiles(manifest, dep, seen))]
}

function textContent(html) {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

function fail(message) {
  throw new Error(`[prerender] ${message}`)
}

async function main() {
  const template = readFileSync(join(dist, 'index.html'), 'utf8')
  if (!template.includes('<div id="root"></div>')) fail('dist/index.html has no empty #root (already prerendered?)')
  if (/rel="canonical"/.test(template)) fail('index.html must not hardcode a canonical; PageMeta owns it')
  if (!/<title data-prerender>[\s\S]*?<\/title>/.test(template)) fail('index.html <title> must carry data-prerender')

  const manifestPath = join(dist, '.vite/manifest.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const vercel = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'))
  const { render } = await import(pathToFileURL(join(ssrDir, 'entry-server.js')).href)

  // The plain client shell handles every route that is not prerendered.
  writeFileSync(join(dist, FALLBACK_FILE), template)

  const routes = sitemapRoutes()
  if (routes.length === 0) fail('no routes found in public/sitemap.xml')

  for (const route of routes) {
    const file = routeFile(route)
    if (route !== '/') {
      const rewrite = vercel.rewrites?.find((r) => r.source === route)
      if (rewrite?.destination !== `/${file}`) fail(`vercel.json needs { "source": "${route}", "destination": "/${file}" }`)
    }

    const { tags, body } = splitHoisted(await render(route))

    const headTags = []
    for (const tag of tags) {
      const isLink = tag.startsWith('<link')
      const rel = isLink ? attr(tag, 'rel') : null
      if (isLink && rel !== 'canonical') {
        // Resource hints (image preloads): keep unless the template already has one.
        const href = attr(tag, 'href')
        if (href && template.includes(`href="${href}"`)) continue
        headTags.push(tag)
        continue
      }
      // Page metadata: marked so src/main.jsx can drop it before React renders its own.
      headTags.push(tag.replace(/^<(\w+)/, '<$1 data-prerender'))
    }

    const pageSource = pageSourceFor(route)
    if (!pageSource) fail(`no page source mapped for ${route} in PAGE_SOURCES`)
    const preloads = chunkFiles(manifest, pageSource)
      .filter((f) => !template.includes(`/${f}"`))
      .map((f) => `<link rel="modulepreload" crossorigin href="/${f}">`)

    const html = template
      .replace(/\s*<title data-prerender>[\s\S]*?<\/title>/, '')
      .replace(/\s*<\/head>/, `\n    ${[...headTags, ...preloads].join('\n    ')}\n  </head>`)
      .replace('<div id="root"></div>', `<div id="root">${body}</div>`)

    // ── Guard rails: fail the build rather than ship broken SEO. ──
    const head = html.slice(0, html.indexOf('</head>'))
    const canonicals = [...head.matchAll(/<link\b[^>]*rel="canonical"[^>]*>/g)]
    if (canonicals.length !== 1) fail(`${route}: expected 1 canonical, found ${canonicals.length}`)
    const canonical = attr(canonicals[0][0], 'href')
    if (new URL(canonical).pathname !== route) fail(`${route}: canonical points at ${canonical}`)
    if ((head.match(/<title\b/g) ?? []).length !== 1) fail(`${route}: expected exactly one <title>`)
    for (const required of ['name="description"', 'property="og:title"', 'property="og:url"', 'property="og:description"', 'name="twitter:card"']) {
      if ((head.match(new RegExp(required, 'g')) ?? []).length !== 1) fail(`${route}: expected exactly one ${required}`)
    }
    if (!html.includes('application/ld+json')) fail(`${route}: missing JSON-LD`)
    if (/<template id="B:|<div hidden id="S:/.test(body)) fail(`${route}: Suspense content was outlined behind a fallback`)
    if (!/<h1\b/.test(body)) fail(`${route}: no <h1> in rendered body`)
    if (textContent(body).length < 500) fail(`${route}: rendered body text looks empty`)

    mkdirSync(dirname(join(dist, file)), { recursive: true })
    writeFileSync(join(dist, file), html)
    console.log(`[prerender] ${route} -> dist/${file}`)
  }

  // Build intermediates; not part of the deployed site.
  rmSync(join(dist, '.vite'), { recursive: true, force: true })
  rmSync(ssrDir, { recursive: true, force: true })
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
