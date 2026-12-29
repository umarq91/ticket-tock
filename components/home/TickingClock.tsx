// A small ticking clock in TicketTock colours: a lime/cyan/pink ring with a
// second hand that ticks once a second. Pure CSS, so it works in server
// components. It stays still for visitors who prefer reduced motion.

type Props = {
  size?: number
  className?: string
}

export function TickingClock({
  size = 48,
  className = "",
}: Props) {
  return (
    <span
      aria-hidden="true"
      className={`tt-clock relative inline-flex shrink-0 items-center justify-center rounded-full ${className}`}
      style={{
        width: size,
        height: size,
      }}
    >
      <svg
        viewBox="0 0 48 48"
        className="h-full w-full"
      >
        <defs>
          <linearGradient
            id="tt-clock-ring"
            x1="0"
            y1="0"
            x2="1"
            y2="1"
          >
            <stop offset="0%" stopColor="#C7FF1A" />
            <stop offset="55%" stopColor="#45DFFF" />
            <stop offset="100%" stopColor="#FF65D8" />
          </linearGradient>
        </defs>

        <circle
          cx="24"
          cy="24"
          r="21"
          fill="#08090B"
          stroke="url(#tt-clock-ring)"
          strokeWidth="3.5"
        />

        {[0, 90, 180, 270].map((angle) => (
          <line
            key={angle}
            x1="24"
            y1="7"
            x2="24"
            y2="10"
            stroke="#ffffff"
            strokeOpacity="0.55"
            strokeWidth="2"
            strokeLinecap="round"
            transform={`rotate(${angle} 24 24)`}
          />
        ))}

        <line
          x1="24"
          y1="24"
          x2="24"
          y2="15"
          stroke="#ffffff"
          strokeWidth="3"
          strokeLinecap="round"
          transform="rotate(-50 24 24)"
        />

        <g className="tt-clock-hand">
          <line
            x1="24"
            y1="27"
            x2="24"
            y2="9"
            stroke="#FF65D8"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>

        <circle
          cx="24"
          cy="24"
          r="2.6"
          fill="#C7FF1A"
        />
      </svg>
    </span>
  )
}
