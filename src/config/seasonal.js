// Seasonal / holiday theme switch.
//
// Everything holiday-related on the site (announcement bar, snowfall, hero
// badge) renders only while isHolidayActive() is true. To turn the theme off
// early, set `enabled: false`. It also switches itself off automatically
// after `endDate` (the theme stays on through the end of that day, local time),
// at which point the normal WELCOME10 PromoBanner comes back on its own.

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
}

export function isHolidayActive(now = new Date()) {
  if (!HOLIDAY_THEME.enabled) return false
  const end = new Date(`${HOLIDAY_THEME.endDate}T23:59:59.999`)
  if (Number.isNaN(end.getTime())) return false
  return now <= end
}
