import { useState } from 'react'
import { Link } from 'react-router-dom'
import { HOLIDAY_THEME } from '../../config/seasonal.js'

const STORAGE_KEY = `rcw-holiday-bar-dismissed-${HOLIDAY_THEME.endDate}`

function readDismissed() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function renderText(text, highlight) {
  if (!highlight || !text.includes(highlight)) return text
  const [before, ...rest] = text.split(highlight)
  return (
    <>
      {before}
      <span className="inline-block whitespace-nowrap rounded-md border border-jscolors-gold/80 bg-jscolors-cream/15 px-1.5 py-px font-bold tracking-[0.1em] text-white">
        {highlight}
      </span>
      {rest.join(highlight)}
    </>
  )
}

export function HolidayAnnouncementBar() {
  const [dismissed, setDismissed] = useState(readDismissed)
  const { text, highlight, linkTo } = HOLIDAY_THEME.announcement

  if (dismissed) return null

  const dismiss = () => {
    setDismissed(true)
    try {
      window.localStorage.setItem(STORAGE_KEY, '1')
    } catch {
      // Storage unavailable (private mode, etc.) — dismissal lasts for this visit only.
    }
  }

  return (
    <aside
      className="relative border-b border-jscolors-gold/40 bg-jscolors-pine text-jscolors-cream"
      aria-label="Holiday promotion"
    >
      <Link
        to={linkTo}
        className="block py-2 pl-3 pr-9 text-center transition hover:bg-black/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-jscolors-gold sm:px-10 sm:py-2.5"
      >
        <p className="text-[13px] font-semibold leading-snug tracking-wide sm:text-base">
          {renderText(text, highlight)}
        </p>
      </Link>
      <button
        type="button"
        onClick={dismiss}
        className="absolute right-1 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded text-lg leading-none text-jscolors-cream/75 transition hover:bg-jscolors-cream/10 hover:text-jscolors-cream sm:right-1.5"
        aria-label="Dismiss holiday promotion"
      >
        ×
      </button>
    </aside>
  )
}
