import { Link } from 'react-router-dom'
import { HOLIDAY_THEME, holidayCta } from '../../config/seasonal.js'
import { BASE_OPTIONS } from '../../data/charms'
import { KEYCHAINS, KEYCHAIN_PRICE_FROM } from '../../data/keychains'
import { BAG_CHARMS, BAG_CHARM_PRICE } from '../../data/bagCharms'
import { WATCHES, WATCH_PRICE_FROM } from '../../data/watches'
import {
  BEST_SELLER_BUNDLES,
  formatBundlePrice,
  getBundleConfiguredListPrice,
  getBundlePath,
} from '../../data/bundles'

function money(n) {
  return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`
}

const STARTING_BRACELET_PRICE = Math.min(...BASE_OPTIONS.map((b) => b.price))
const GOLD_BRACELET = BASE_OPTIONS.find((b) => b.id === 'gold') ?? BASE_OPTIONS[0]

const GIFTS = [
  {
    label: 'Charm keychains',
    price: `from ${money(KEYCHAIN_PRICE_FROM)}`,
    image: KEYCHAINS[0]?.image,
    to: '/shop#keychains',
  },
  {
    label: 'Beaded bag charms',
    price: money(BAG_CHARM_PRICE),
    image: BAG_CHARMS.find((b) => b.image)?.image,
    to: '/shop#bag-charms',
  },
  {
    label: 'Custom charm bracelets',
    price: `from ${money(STARTING_BRACELET_PRICE)}`,
    image: GOLD_BRACELET?.image,
    to: '/create',
  },
  {
    label: 'Charm watches',
    price: `from ${money(WATCH_PRICE_FROM)}`,
    image: WATCHES[0]?.image,
    to: '/shop#watches',
  },
]

export function HolidayGiftGuide() {
  const { eyebrow, title, subtitle } = HOLIDAY_THEME.giftGuide

  return (
    <section className="px-4 py-12 md:py-14" aria-labelledby="holiday-gift-guide-heading">
      <div className="mx-auto max-w-6xl text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-jscolors-pine">✦ {eyebrow} ✦</p>
        <h2 id="holiday-gift-guide-heading" className="mt-2 font-display text-3xl font-bold text-jscolors-ink md:text-4xl">
          {title}
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-jscolors-ink/75">{subtitle}</p>

        <ul className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {GIFTS.map((g) => (
            <li key={g.label}>
              <Link
                to={g.to}
                className="retro-card retro-card-hover group flex h-full flex-col overflow-hidden text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-jscolors-gold"
              >
                <div className="relative flex aspect-square items-center justify-center bg-jscolors-cream/70 p-4">
                  {g.image ? (
                    <img src={g.image} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain" />
                  ) : null}
                  <span className="absolute left-2 top-2 rounded-full bg-jscolors-pine px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-jscolors-cream">
                    Gift idea
                  </span>
                </div>
                <div className="flex flex-1 flex-col border-t border-jscolors-gold/25 px-3 py-3 sm:px-4">
                  <span className="font-display text-base font-semibold leading-snug text-jscolors-ink sm:text-lg">{g.label}</span>
                  <span className="mt-0.5 text-sm font-semibold text-jscolors-blue">{g.price}</span>
                  <span className="mt-auto pt-2 text-xs font-semibold text-jscolors-gold-warm group-hover:underline">Shop →</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>

        <h3 className="mt-10 font-display text-2xl font-bold text-jscolors-ink">Ready to gift</h3>
        <p className="mx-auto mt-1 max-w-xl text-sm text-jscolors-ink/70">
          Our best-selling bracelets, already designed. Pick a size and it&apos;s done.
        </p>
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {BEST_SELLER_BUNDLES.map((bundle) => (
            <li key={bundle.id}>
              <Link
                to={getBundlePath(bundle)}
                className="retro-card retro-card-hover group flex h-full flex-col overflow-hidden text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-jscolors-gold"
              >
                <img
                  src={bundle.image}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="aspect-[4/3] w-full object-cover"
                />
                <div className="flex flex-1 flex-col border-t border-jscolors-gold/25 px-3 py-3 sm:px-4">
                  <span className="font-display text-base font-semibold leading-snug text-jscolors-ink sm:text-lg">{bundle.name}</span>
                  <span className="mt-0.5 text-sm font-semibold text-jscolors-blue">
                    {formatBundlePrice(getBundleConfiguredListPrice(bundle))}
                  </span>
                  <span className="mt-auto pt-2 text-xs font-semibold text-jscolors-gold-warm group-hover:underline">View bracelet →</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>

        <Link
          to="/shop"
          className={`mt-8 inline-flex min-h-11 items-center justify-center rounded-full border border-jscolors-gold/55 bg-jscolors-cta px-8 py-2.5 text-sm font-semibold text-jscolors-cream shadow-lg shadow-jscolors-cta/20 transition hover:bg-jscolors-cta-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-jscolors-gold sm:text-base${holidayCta('full')}`}
        >
          Browse all gifts
        </Link>
      </div>
    </section>
  )
}
