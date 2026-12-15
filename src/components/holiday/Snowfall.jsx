import { useLocation } from 'react-router-dom'
import { useReducedMotion } from 'framer-motion'
import { HOLIDAY_THEME } from '../../config/seasonal.js'

const FLAKE_COUNT = 32

// Deterministic pseudo-random in [0, 1) so render stays pure (no Math.random).
function rand(seed) {
  const x = Math.sin(seed * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

function buildFlakes() {
  return Array.from({ length: FLAKE_COUNT }, (_, i) => {
    const size = 3 + rand(i + 1) * 4 // 3–7px
    return {
      id: i,
      left: `${rand(i + 101) * 100}%`,
      size,
      gold: i % 4 === 0,
      opacity: 0.35 + rand(i + 201) * 0.4,
      fallDuration: `${14 + rand(i + 301) * 12}s`, // 14–26s: slow and calm
      swayDuration: `${3.5 + rand(i + 401) * 3}s`,
      delay: `-${rand(i + 501) * 26}s`, // negative = already mid-fall on load
      // Every other flake is hidden on small screens (~16 on phones).
      mobileHidden: i % 2 === 1,
    }
  })
}

const FLAKES = buildFlakes()

// Soft decorative snow. Fixed, non-interactive, hidden from assistive tech,
// below the header (z-50) and cart drawer, and not rendered at all for users
// who prefer reduced motion or on the builder / checkout routes.
export function Snowfall() {
  const reduceMotion = useReducedMotion()
  const { pathname } = useLocation()

  if (reduceMotion) return null
  if (HOLIDAY_THEME.snowfallHiddenOn.includes(pathname)) return null

  return (
    <div className="pointer-events-none fixed inset-0 z-30 overflow-hidden" aria-hidden>
      {FLAKES.map((f) => (
        <span
          key={f.id}
          className={`holiday-flake-fall absolute top-0 ${f.mobileHidden ? 'hidden sm:block' : 'block'}`}
          style={{ left: f.left, animationDuration: f.fallDuration, animationDelay: f.delay }}
        >
          <span
            className="holiday-flake-sway block rounded-full"
            style={{
              width: f.size,
              height: f.size,
              opacity: f.opacity,
              animationDuration: f.swayDuration,
              background: f.gold ? 'var(--color-jscolors-gold)' : '#fffdf8',
              boxShadow: f.gold
                ? '0 0 4px rgba(166, 118, 46, 0.45)'
                : '0 0 3px rgba(43, 38, 32, 0.18), 0 0 6px rgba(255, 255, 255, 0.9)',
            }}
          />
        </span>
      ))}
    </div>
  )
}
