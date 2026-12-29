// The TicketTock logo as a living clock (same design as the app's home screen).
// - The whole logo gives a small heartbeat every second, with a light-blue
//   ripple ring.
// - The needle swings tick… tock… once a second.
// - The nine dial segments go dark one by one over ten seconds, then all light
//   up again: the price dropping.
// Pure CSS (see the tt-logo rules in app/globals.css), so it works in server
// components. With Reduce Motion on, the segments still drain and the needle
// still ticks; only the pulse and ripple stop.

const LOGO_LIME = "#DAF21A"

const BODY =
  "M655 226 C470 232 322 360 287 537 Q352 547 355 610 Q352 680 275 685 L260 822 Q262 845 290 843 Q352 838 360 885 Q362 908 347 930 L470 1055 Q492 1070 518 1056 L560 1014 Q580 1000 610 1001 C790 1006 940 905 1000 786 L905 741 A272 272 0 1 1 655 346 Z"

const SEGMENTS = [
  "M697 349 L713 230 A392 392 0 0 1 769 242 L736 357 A272 272 0 0 0 697 349 Z",
  "M752 362 L791 253 A388 388 0 0 1 843 276 L789 378 A272 272 0 0 0 752 362 Z",
  "M803 387 L862 292 A384 384 0 0 1 908 325 L836 410 A272 272 0 0 0 803 387 Z",
  "M848 422 L923 344 A380 380 0 0 1 960 385 L875 451 A272 272 0 0 0 848 422 Z",
  "M885 465 L971 407 A376 376 0 0 1 999 454 L905 500 A272 272 0 0 0 885 465 Z",
  "M912 515 L1004 477 A372 372 0 0 1 1021 529 L924 553 A272 272 0 0 0 912 515 Z",
  "M928 570 L1022 553 A368 368 0 0 1 1028 606 L932 609 A272 272 0 0 0 928 570 Z",
  "M932 627 L1024 629 A364 364 0 0 1 1018 682 L928 666 A272 272 0 0 0 932 627 Z",
  "M924 683 L1010 704 A360 360 0 0 1 993 754 L912 721 A272 272 0 0 0 924 683 Z",
]

const NEEDLE = "M636 596 L764 410 Q776 400 781 414 L700 604 Z"

type Props = {
  size?: number
  label: string
  className?: string
}

export function PulsingLogo({ size = 150, label, className = "" }: Props) {
  return (
    <span
      role="img"
      aria-label={label}
      className={`relative inline-block shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <span
        aria-hidden="true"
        className="tt-logo-ripple pointer-events-none absolute inset-0 rounded-full border-2 border-[#45dfff]"
      />

      <svg
        aria-hidden="true"
        viewBox="0 0 1254 1254"
        width={size}
        height={size}
        className="tt-logo-beat relative block h-full w-full"
      >
        <defs>
          <linearGradient id="ttLogoRing" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#B517FF" />
            <stop offset="0.42" stopColor="#3B5BFF" />
            <stop offset="0.72" stopColor="#12C8F0" />
            <stop offset="1" stopColor="#A6F53C" />
          </linearGradient>
        </defs>

        <circle
          cx="627"
          cy="627"
          r="597"
          fill="#050816"
          stroke="url(#ttLogoRing)"
          strokeWidth="30"
        />

        <path d={BODY} fill={LOGO_LIME} />

        {SEGMENTS.map((d, index) => (
          <path
            key={d}
            d={d}
            fill={LOGO_LIME}
            className={`tt-logo-seg tt-logo-seg-${index}`}
          />
        ))}

        <g className="tt-logo-needle">
          <path d={NEEDLE} fill={LOGO_LIME} />
        </g>

        <circle cx="660" cy="618" r="42" fill={LOGO_LIME} />
      </svg>
    </span>
  )
}
