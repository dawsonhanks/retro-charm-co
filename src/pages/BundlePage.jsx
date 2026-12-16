import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageMeta } from '../components/PageMeta'
import { InventoryStatusBanner } from '../components/InventoryStatusBanner'
import {
  BEST_SELLER_BUNDLES,
  formatBundlePrice,
  getBundleById,
  getBundlePath,
  resolveBundle,
  withBundleSize,
} from '../data/bundles'
import { SIZE_OPTIONS, getCharmById, getCharmCapacity } from '../data/charms'
import { buildBundleProductJsonLd, buildWebPageJsonLd } from '../data/structuredData'
import { useInventory } from '../hooks/useInventory'
import { useAddBundleToCart } from '../hooks/useAddBundleToCart'
import { trackBundleViewed, trackCreateBraceletClicked, trackSizeSelected } from '../lib/analytics'
import { holidayCta } from '../config/seasonal.js'
import NotFound from './NotFound.jsx'

const SOURCE = 'bundle_page'

/** @param {import('../data/bundles').BundleDefinition} bundle */
function getBundlePageMeta(bundle, price) {
  return {
    title: `${bundle.name} Italian Charm Bracelet | RetroCharm Co`,
    description: `${bundle.description} Ready-made in your size for ${formatBundlePrice(price)}, handmade in Utah.`,
  }
}

export default function BundlePage() {
  const { id } = useParams()
  const bundle = getBundleById(id)
  if (!bundle) return <NotFound />
  // Keyed so switching between bundle pages resets size and feedback state.
  return <BundleDetail key={bundle.id} bundle={bundle} />
}

/** @param {{ bundle: import('../data/bundles').BundleDefinition }} props */
function BundleDetail({ bundle }) {
  const inventory = useInventory()
  const { addBundle, addingId, feedback } = useAddBundleToCart({ source: SOURCE })
  const [sizeLinks, setSizeLinks] = useState(bundle.charmCount)

  const inventoryStatus = inventory.verified ? inventory.status : 'unavailable'
  // Same calculation as the Shop cards: base + resolved charms from the live catalog.
  // Before live stock arrives (and in the prerendered HTML) this is the catalog price.
  const resolved = useMemo(() => {
    const result = resolveBundle(withBundleSize(bundle, sizeLinks), inventory.map, { status: inventoryStatus })
    return inventory.purchasesBlocked ? { ...result, available: false } : result
  }, [bundle, sizeLinks, inventory.map, inventoryStatus, inventory.purchasesBlocked])

  const inventoryReady = inventory.verified
  const stockLookupBlocked = inventory.purchasesBlocked && !inventory.loading
  const { base, available, resolvedCharms, substitutionsApplied, unavailableCharms, plainLinkCount, price } = resolved
  const adding = addingId === bundle.id
  const metalLabel = base?.metal === 'gold' ? 'Gold' : 'Silver'

  // Show the configured charms until live stock says otherwise.
  const charmsToShow =
    inventoryReady && available ? resolvedCharms : bundle.charmIds.map((charmId) => getCharmById(charmId)).filter(Boolean)

  const meta = getBundlePageMeta(bundle, resolved.configuredListPrice)
  const path = getBundlePath(bundle)

  useEffect(() => {
    trackBundleViewed({
      bundleId: bundle.id,
      baseColor: base?.metal ?? null,
      charmCount: bundle.charmIds.length,
      listPrice: resolved.configuredListPrice,
      source: SOURCE,
    })
    // Once per page view; price/base changes must not re-fire it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundle.id])

  function handleSizeChange(nextSize) {
    if (nextSize === sizeLinks) return
    setSizeLinks(nextSize)
    trackSizeSelected({
      sizeLinks: nextSize,
      charmCapacity: getCharmCapacity(nextSize, bundle.baseId),
      baseColor: base?.metal ?? null,
      source: SOURCE,
    })
  }

  const stockLabel = !inventoryReady
    ? stockLookupBlocked
      ? 'Availability unavailable'
      : 'Checking stock…'
    : available
      ? 'In stock'
      : 'Sold out'

  return (
    <>
      <PageMeta
        title={meta.title}
        description={meta.description}
        path={path}
        image={bundle.image}
        type="product"
        jsonLd={[
          buildWebPageJsonLd({ title: meta.title, description: meta.description, path }),
          buildBundleProductJsonLd(bundle, {
            price,
            availability: inventoryReady ? (available ? 'InStock' : 'OutOfStock') : null,
          }),
        ]}
      />

      <div className="mx-auto max-w-5xl px-4 pb-16 pt-4 md:pt-10">
        <nav aria-label="Breadcrumb" className="text-xs text-jscolors-ink/60">
          <ol className="flex flex-wrap items-center gap-1">
            <li>
              <Link to="/shop" className="underline-offset-2 hover:underline">Shop</Link>
            </li>
            <li aria-hidden>›</li>
            <li>
              <Link to="/shop#best-sellers" className="underline-offset-2 hover:underline">Ready-made bracelets</Link>
            </li>
            <li aria-hidden>›</li>
            <li aria-current="page" className="font-semibold text-jscolors-ink/80">{bundle.name}</li>
          </ol>
        </nav>

        <div className="mt-4 grid gap-6 md:mt-6 md:grid-cols-2 md:gap-10">
          <div className="relative -mx-4 overflow-hidden bg-jscolors-cream sm:mx-0 sm:rounded-3xl sm:border-2 sm:border-jscolors-gold/35">
            <img
              src={bundle.image}
              alt={bundle.imageAlt}
              width={800}
              height={600}
              className="aspect-[4/3] h-auto w-full object-cover"
              fetchPriority="high"
              decoding="async"
            />
            <span className="absolute left-3 top-3 rounded-full bg-jscolors-ink/80 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
              {stockLabel}
            </span>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-jscolors-gold-warm">Ready-made bracelet</p>
            <h1 className="mt-2 font-display text-3xl font-bold text-jscolors-ink md:text-4xl">{bundle.name}</h1>
            <p className="mt-2 font-display text-3xl font-bold text-jscolors-blue">{formatBundlePrice(price)}</p>
            <p className="mt-1 text-xs text-jscolors-ink/60">
              {metalLabel} · {sizeLinks} links
              {plainLinkCount > 0 ? ` · includes ${plainLinkCount} free plain links` : ''}
            </p>
            {resolved.priceDeltaFromConfigured !== 0 && inventoryReady && available ? (
              <p className="mt-1 text-xs text-jscolors-ink/60">Live price reflects available charms.</p>
            ) : null}

            <p className="mt-4 text-jscolors-ink/80">{bundle.description}</p>

            <fieldset className="mt-6">
              <legend className="text-sm font-semibold text-jscolors-ink">Bracelet size</legend>
              <p className="mt-1 text-xs text-jscolors-ink/60">
                Size doesn&apos;t change the price; extra links are plain fillers.{' '}
                <Link to="/materials" className="font-semibold text-jscolors-blue underline underline-offset-2">
                  Sizing help
                </Link>
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {SIZE_OPTIONS.map((option) => {
                  const selected = option.charmCount === sizeLinks
                  return (
                    <button
                      key={option.charmCount}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleSizeChange(option.charmCount)}
                      className={`min-h-12 rounded-xl border-2 px-2 py-1.5 text-center transition focus:outline-none focus-visible:ring-2 focus-visible:ring-jscolors-gold ${
                        selected
                          ? 'border-jscolors-blue bg-jscolors-blue text-jscolors-cream'
                          : 'border-jscolors-gold/35 bg-white/80 text-jscolors-ink hover:border-jscolors-blue/60'
                      }`}
                    >
                      <span className="block text-sm font-bold">{option.charmCount} links</span>
                      <span className={`block text-[11px] ${selected ? 'text-jscolors-cream/85' : 'text-jscolors-ink/60'}`}>
                        {option.lengthInches}&quot;
                      </span>
                    </button>
                  )
                })}
              </div>
            </fieldset>

            {inventory.outageMessage ? (
              <InventoryStatusBanner
                className="mt-5"
                message={inventory.outageMessage}
                onRetry={inventory.retry}
                retrying={inventory.retrying}
              />
            ) : null}

            {inventoryReady && !available ? (
              <>
                <div className="mt-6 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="status">
                  {unavailableCharms.length > 0
                    ? `Sold out: ${unavailableCharms.map((c) => c.name).join(', ')}. You can still build a similar look.`
                    : 'This bracelet is sold out right now.'}
                </div>
                <Link
                  to="/create"
                  className="mt-3 block min-h-12 w-full rounded-full border-2 border-jscolors-cta px-4 py-3 text-center text-base font-semibold text-jscolors-cta transition hover:bg-jscolors-cta hover:text-jscolors-cream focus:outline-none focus-visible:ring-2 focus-visible:ring-jscolors-gold"
                  onClick={() => trackCreateBraceletClicked({ source: SOURCE })}
                >
                  Build a Similar Bracelet
                </Link>
              </>
            ) : (
              <button
                type="button"
                onClick={() => addBundle(bundle.id, { charmCount: sizeLinks })}
                disabled={!inventoryReady || !available || addingId != null}
                className={`mt-6 min-h-12 w-full rounded-full bg-jscolors-cta px-4 py-3 text-base font-semibold text-jscolors-cream transition hover:bg-jscolors-cta-hover disabled:cursor-not-allowed disabled:opacity-60${holidayCta('subtle')}`}
              >
                {adding
                  ? 'Adding…'
                  : !inventoryReady
                    ? stockLookupBlocked
                      ? 'Availability unavailable'
                      : 'Checking stock…'
                    : `Add to Cart · ${formatBundlePrice(price)}`}
              </button>
            )}

            <div
              className={`mt-3 rounded-xl px-4 py-3 text-center text-sm ${
                feedback ? (feedback.type === 'error' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-900') : 'sr-only'
              }`}
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              {feedback?.message ?? ''}
            </div>

            {substitutionsApplied.length > 0 && inventoryReady ? (
              <p className="mt-3 text-xs leading-relaxed text-jscolors-ink/70">
                Substitutions: {substitutionsApplied.map((s) => `${s.from.name} → ${s.to.name}`).join(', ')}
              </p>
            ) : null}
          </div>
        </div>

        <section className="mt-10" aria-labelledby="bundle-charms-heading">
          <h2 id="bundle-charms-heading" className="font-display text-2xl font-bold text-jscolors-ink">
            Charms in this bracelet
          </h2>
          <ul className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-6">
            {charmsToShow.map((charm) => (
              <li key={charm.id} className="rounded-2xl border border-jscolors-gold/30 bg-white/85 p-2 text-center">
                <img
                  src={charm.image}
                  alt=""
                  width={96}
                  height={96}
                  loading="lazy"
                  decoding="async"
                  className="mx-auto aspect-square w-full max-w-24 object-contain"
                />
                <span className="mt-1 block text-xs font-medium leading-snug text-jscolors-ink/85">{charm.name}</span>
                <span className="block text-[11px] text-jscolors-ink/55">{formatBundlePrice(charm.price)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-jscolors-ink/70">
            Want to swap a charm?{' '}
            <Link
              to="/create"
              className="font-semibold text-jscolors-blue underline underline-offset-2"
              onClick={() => trackCreateBraceletClicked({ source: SOURCE })}
            >
              Customize it in Charm Studio
            </Link>
            .
          </p>
        </section>

        <nav className="mt-12" aria-labelledby="more-bundles-heading">
          <h2 id="more-bundles-heading" className="font-display text-xl font-bold text-jscolors-ink">
            More ready-made bracelets
          </h2>
          <ul className="mt-3 grid grid-cols-3 gap-3">
            {BEST_SELLER_BUNDLES.filter((other) => other.id !== bundle.id).map((other) => (
              <li key={other.id}>
                <Link
                  to={getBundlePath(other)}
                  className="block overflow-hidden rounded-2xl border border-jscolors-gold/30 bg-white/85 focus:outline-none focus-visible:ring-2 focus-visible:ring-jscolors-gold"
                >
                  <img src={other.image} alt="" loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover" />
                  <span className="block px-2 py-2 text-xs font-semibold text-jscolors-ink sm:text-sm">{other.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </>
  )
}
