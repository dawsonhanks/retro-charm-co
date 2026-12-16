import { useState } from 'react'
import { getShippingCutoffState } from '../../config/seasonal.js'

function daysLeftLabel(daysLeft) {
  if (daysLeft <= 0) return 'Last day!'
  if (daysLeft === 1) return '1 day left'
  return `${daysLeft} days left`
}

/**
 * "Order by … for Christmas delivery" line. `tone="dark"` for use on the
 * blue Shop header; default is for cream backgrounds.
 */
export function HolidayShippingNotice({ tone = 'light', className = '' }) {
  const [state] = useState(() => getShippingCutoffState())
  if (!state) return null

  const dark = tone === 'dark'
  const wrap = dark
    ? 'border-jscolors-cream/35 bg-jscolors-cream/10 text-jscolors-cream'
    : 'border-jscolors-pine/30 bg-jscolors-pine/[0.07] text-jscolors-pine'
  const chip = dark ? 'bg-jscolors-cream text-jscolors-pine' : 'bg-jscolors-pine text-jscolors-cream'

  return (
    <p
      className={`inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-2xl border px-3.5 py-1.5 text-[13px] font-semibold leading-snug sm:text-sm ${wrap} ${className}`}
    >
      <span aria-hidden>🎁</span>
      <span>{state.text}</span>
      {state.phase === 'before' ? (
        <span className={`rounded-full px-2 py-px text-[11px] font-bold uppercase tracking-wide ${chip}`}>
          {daysLeftLabel(state.daysLeft)}
        </span>
      ) : null}
    </p>
  )
}
