import { HOLIDAY_THEME } from '../../config/seasonal.js'

function Sparkle({ className = '' }) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden>
      <path d="M8 0l1.6 6.4L16 8l-6.4 1.6L8 16l-1.6-6.4L0 8l6.4-1.6z" fill="currentColor" />
    </svg>
  )
}

export function HolidayHeroBadge() {
  return (
    <p className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-jscolors-gold/70 bg-jscolors-pine px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-jscolors-cream shadow-sm shadow-jscolors-pine/20 sm:mb-3 sm:text-xs">
      <Sparkle className="h-2.5 w-2.5 text-[#e2c48a]" />
      {HOLIDAY_THEME.heroBadge}
      <Sparkle className="h-2.5 w-2.5 text-[#e2c48a]" />
    </p>
  )
}
