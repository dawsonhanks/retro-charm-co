// Seasonal / holiday theme switch.
//
// Everything holiday-related on the site (announcement bar, snowfall, hero
// badge, festive buttons, gift guide, charm picks, shipping-cutoff notice,
// garland, favicon) renders only while isHolidayActive() is true. To turn the
// theme off early, set `enabled: false`. It also switches itself off
// automatically after `endDate` (the theme stays on through the end of that
// day, local time), at which point the normal WELCOME10 PromoBanner comes back
// on its own.

export const HOLIDAY_THEME = {
  enabled: true,
  endDate: '2027-01-02',

  announcement: {
    // Edit freely. If `highlight` appears in `text`, it is shown as a code chip.
    text: '🎄 Build the perfect stocking stuffer — 10% off your first order with code WELCOME10',
    highlight: 'WELCOME10',
    linkTo: '/create',
  },

  heroBadge: 'Holiday Gift Shop',

  // Routes where the snowfall overlay is never shown (builder + checkout flow).
  snowfallHiddenOn: ['/create', '/cart', '/order-confirmation'],

  // "Last day to order" notice (Home hero + Shop header).
  // Shown through the end of `cutoffDate`; then `afterText` until `hideAfter`;
  // nothing after that. `{date}` is replaced with e.g. "Fri, Dec 18".
  shippingCutoff: {
    cutoffDate: '2026-12-18',
    beforeText: 'Order by {date} for Christmas delivery',
    afterText: 'The Christmas delivery cutoff has passed — orders placed now may arrive after Dec 25.',
    hideAfter: '2026-12-25',
  },

  giftGuide: {
    eyebrow: 'Holiday Gift Guide',
    title: 'Stocking stuffers & easy gifts',
    subtitle: 'Little extras they will actually wear, from keychains to custom bracelets.',
  },

  charmPicks: {
    eyebrow: 'Red, green & gold',
    title: 'Holiday-color charms',
    subtitle: 'Mix these into a bracelet for a festive look that still works all year.',
    // Charm IDs from src/data/charms.js. Unknown IDs are skipped.
    ids: [
      'g-bow-red-with-pearl',
      's-star-green',
      'g-heart-red-and-gold',
      's-star-gold',
      'g-star-red-layered',
      'g-heart-red',
      'g-star-dangle-gold',
      's-star-dangle-silver',
    ],
  },
}

function endOfDay(isoDate) {
  return new Date(`${isoDate}T23:59:59.999`)
}

export function isHolidayActive(now = new Date()) {
  if (!HOLIDAY_THEME.enabled) return false
  const end = endOfDay(HOLIDAY_THEME.endDate)
  if (Number.isNaN(end.getTime())) return false
  return now <= end
}

/**
 * Extra class(es) for festive buttons; '' when the theme is off, so the
 * button's className is unchanged. Variants: 'full' (dark CTA with sparkle),
 * 'light' (light/outlined CTA with sparkle), 'subtle' (repeated card buttons).
 */
export function holidayCta(variant = 'full') {
  if (!isHolidayActive()) return ''
  if (variant === 'subtle') return ' holiday-cta-subtle'
  if (variant === 'light') return ' holiday-cta holiday-cta--light'
  return ' holiday-cta'
}

/**
 * @returns {null | { phase: 'before', text: string, daysLeft: number } | { phase: 'after', text: string }}
 */
export function getShippingCutoffState(now = new Date()) {
  if (!isHolidayActive(now)) return null
  const { cutoffDate, beforeText, afterText, hideAfter } = HOLIDAY_THEME.shippingCutoff
  const cutoff = endOfDay(cutoffDate)
  if (Number.isNaN(cutoff.getTime())) return null

  if (now <= cutoff) {
    const label = cutoff.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const cutoffDay = new Date(cutoff.getFullYear(), cutoff.getMonth(), cutoff.getDate())
    const daysLeft = Math.round((cutoffDay - today) / 86_400_000)
    return { phase: 'before', text: beforeText.replace('{date}', label), daysLeft }
  }
  if (hideAfter && now <= endOfDay(hideAfter)) {
    return { phase: 'after', text: afterText }
  }
  return null
}
