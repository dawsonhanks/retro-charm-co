// Draped pine garland with ornaments, shown just above the footer.
// Scales uniformly (no stretching), so ornaments stay round at every width.
const SWAGS = 4
const W = 1000
const SWAG_W = W / SWAGS
const TOP = 8
const DIP = 44 // control-point depth; the curve's lowest point is (TOP + DIP) / 2

const PATH =
  `M0 ${TOP} ` +
  Array.from({ length: SWAGS }, (_, i) => `Q${i * SWAG_W + SWAG_W / 2} ${DIP} ${(i + 1) * SWAG_W} ${TOP}`).join(' ')

const ORNAMENT_COLORS = ['var(--color-jscolors-gold)', '#9e2f3c', 'var(--color-jscolors-pink)', '#9e2f3c']
const LOW_Y = (TOP + DIP) / 2

function Star({ x, y, r = 7 }) {
  const s = r * 0.3
  return (
    <path
      d={`M${x} ${y - r}L${x + s} ${y - s}L${x + r} ${y}L${x + s} ${y + s}L${x} ${y + r}L${x - s} ${y + s}L${x - r} ${y}L${x - s} ${y - s}Z`}
      fill="var(--color-jscolors-gold)"
    />
  )
}

export function HolidayGarland() {
  return (
    <div className="pointer-events-none px-4 pb-3 pt-8" aria-hidden>
      <svg viewBox={`0 0 ${W} 54`} className="mx-auto block h-auto w-full max-w-5xl">
        <path d={PATH} fill="none" stroke="var(--color-jscolors-pine)" strokeWidth="7" strokeLinecap="round" />
        <path
          d={PATH}
          fill="none"
          stroke="#2f6b50"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray="1 6"
        />
        {Array.from({ length: SWAGS }, (_, i) => {
          const x = i * SWAG_W + SWAG_W / 2
          return (
            <g key={i}>
              <line x1={x} y1={LOW_Y + 2} x2={x} y2={LOW_Y + 9} stroke="var(--color-jscolors-gold)" strokeWidth="1.5" />
              <circle cx={x} cy={LOW_Y + 15} r="7" fill={ORNAMENT_COLORS[i % ORNAMENT_COLORS.length]} />
              <circle cx={x - 2.2} cy={LOW_Y + 12.8} r="1.8" fill="#fff" fillOpacity="0.45" />
            </g>
          )
        })}
        {Array.from({ length: SWAGS - 1 }, (_, i) => (
          <Star key={i} x={(i + 1) * SWAG_W} y={TOP} />
        ))}
      </svg>
    </div>
  )
}
