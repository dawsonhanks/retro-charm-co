import { Link } from 'react-router-dom'
import { HOLIDAY_THEME, holidayCta } from '../../config/seasonal.js'
import { DEFAULT_CHARM_PRICE, getCharmById } from '../../data/charms'
import { trackCreateBraceletClicked } from '../../lib/analytics'

// Static showcase only: no inventory lookup here (that would add a Supabase
// request per Home visit). Live stock is enforced in the Charm Studio.
const PICKS = HOLIDAY_THEME.charmPicks.ids.map((id) => getCharmById(id)).filter((c) => c?.image)

export function HolidayCharmPicks() {
  const { eyebrow, title, subtitle } = HOLIDAY_THEME.charmPicks
  if (PICKS.length < 4) return null

  return (
    <section className="px-4 py-12 md:py-14" aria-labelledby="holiday-charm-picks-heading">
      <div className="mx-auto max-w-4xl rounded-3xl border-2 border-jscolors-gold/30 bg-white/45 px-5 py-10 text-center shadow-[var(--shadow-retro-card)] md:px-10">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-jscolors-pine">✦ {eyebrow} ✦</p>
        <h2 id="holiday-charm-picks-heading" className="mt-2 font-display text-2xl font-bold text-jscolors-ink md:text-3xl">
          {title}
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-jscolors-ink/75 sm:text-base">
          {subtitle} Charms from ${DEFAULT_CHARM_PRICE.toFixed(2)}.
        </p>

        <ul className="mx-auto mt-6 grid max-w-2xl grid-cols-4 gap-2.5 sm:gap-4">
          {PICKS.map((c) => (
            <li key={c.id} className="flex flex-col items-center gap-1.5">
              <div className="flex aspect-square w-full items-center justify-center rounded-2xl border border-jscolors-gold/30 bg-jscolors-cream/70 p-2.5">
                <img src={c.image} alt={c.name} title={c.name} loading="lazy" decoding="async" className="h-full w-full object-contain" />
              </div>
              <span className="hidden text-[11px] font-medium leading-tight text-jscolors-ink/70 sm:block">{c.name}</span>
            </li>
          ))}
        </ul>

        <Link
          to="/create"
          onClick={() => trackCreateBraceletClicked({ source: 'holiday_charm_picks' })}
          className={`mt-7 inline-flex min-h-11 items-center justify-center rounded-full border border-jscolors-gold/55 bg-jscolors-cta px-8 py-2.5 text-sm font-semibold text-jscolors-cream shadow-lg shadow-jscolors-cta/20 transition hover:bg-jscolors-cta-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-jscolors-gold sm:text-base${holidayCta('full')}`}
        >
          Build a holiday bracelet
        </Link>
      </div>
    </section>
  )
}
