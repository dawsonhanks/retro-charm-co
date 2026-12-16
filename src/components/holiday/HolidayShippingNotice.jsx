import { useState } from 'react'
import { getShippingCutoffState } from '../../config/seasonal.js'

/**
 * Holiday shipping-time notice. `tone="dark"` for use on the
 * blue Shop header; default is for cream backgrounds.
 */
export function HolidayShippingNotice({ tone = 'light', className = '' }) {
  const [state] = useState(() => getShippingCutoffState())
  if (!state) return null

  const dark = tone === 'dark'
  const wrap = dark
    ? 'border-jscolors-cream/35 bg-jscolors-cream/10 text-jscolors-cream'
    : 'border-jscolors-pine/30 bg-jscolors-pine/[0.07] text-jscolors-pine'

  return (
    <p
      className={`inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-2xl border px-3.5 py-1.5 text-[13px] font-semibold leading-snug sm:text-sm ${wrap} ${className}`}
    >
      <span>
        <span aria-hidden>🎁 </span>
        {state.text}
      </span>
    </p>
  )
}
