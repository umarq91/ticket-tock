"use client"

// Option C of the countdown mock-up: Tock, ticket in hand, inside a ring
// that fills up as the drop gets closer. He pulses slowly when the drop is
// days away, faster when it is hours away, and quickly in the last hour.
// People who ask for less motion see him still.

import { useTranslations } from "next-intl"

import type { CountdownStage } from "@/lib/events/countdownDisplay"

const RADIUS = 46
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

const BEAT_SECONDS: Record<CountdownStage, number> = {
  date: 2.8,
  hours: 1.8,
  live: 0.9,
}

export function TockCountdownBadge({
  progress,
  stage,
  size = 104,
  tone = "drop",
}: {
  // 0 to 1, or null to leave the ring empty.
  progress: number | null
  stage: CountdownStage
  size?: number
  tone?: "drop" | "salesClose"
}) {
  const t =
    useTranslations(
      "PriceCountdown",
    )

  const gradientId =
    `tock-ring-${tone}`

  return (
    <span
      className="relative block shrink-0"
      style={{
        width: size,
        height: size,
      }}
    >
      <svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        className="absolute inset-0 h-full w-full"
      >
        <defs>
          <linearGradient
            id={gradientId}
            x1="0"
            y1="0"
            x2="1"
            y2="1"
          >
            {tone === "drop" ? (
              <>
                <stop offset="0" stopColor="#45dfff" />
                <stop offset="0.5" stopColor="#b46bff" />
                <stop offset="1" stopColor="#ff65d8" />
              </>
            ) : (
              <>
                <stop offset="0" stopColor="#c7ff1a" />
                <stop offset="1" stopColor="#45dfff" />
              </>
            )}
          </linearGradient>
        </defs>

        <circle
          cx="50"
          cy="50"
          r={RADIUS}
          fill="none"
          stroke="#22252b"
          strokeWidth="5"
        />

        {progress !== null && (
          <circle
            cx="50"
            cy="50"
            r={RADIUS}
            fill="none"
            stroke={`url(#${gradientId})`}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={`${(CIRCUMFERENCE * Math.max(0.02, progress)).toFixed(2)} ${CIRCUMFERENCE.toFixed(2)}`}
            transform="rotate(-90 50 50)"
          />
        )}
      </svg>

      <span
        className="absolute overflow-hidden rounded-full bg-[radial-gradient(circle_at_50%_40%,#1e2230_0%,#08090b_70%)]"
        style={{
          inset: size * 0.08,
        }}
      >
        <img
          src="/images/tock-cutout.webp"
          alt={t("tockAlt")}
          className="tock-beat absolute left-[6%] top-[8%] block h-auto w-[92%]"
          style={{
            animationDuration: `${BEAT_SECONDS[stage]}s`,
          }}
        />
      </span>

      <style jsx>{`
        .tock-beat {
          transform-origin: 50% 60%;
          animation-name: tockBeat;
          animation-timing-function: ease-in-out;
          animation-iteration-count: infinite;
        }

        @keyframes tockBeat {
          0%,
          100% {
            transform: scale(1);
          }
          50% {
            transform: scale(1.07);
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .tock-beat {
            animation: none;
          }
        }
      `}</style>
    </span>
  )
}

// Option B: the TicketTock logo in place of the old arrow icon.
export function LogoBadge({
  size = 20,
  glow = false,
}: {
  size?: number
  glow?: boolean
}) {
  return (
    <img
      src="/images/logo-badge.png"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      className={`block shrink-0 ${
        glow
          ? "drop-shadow-[0_0_8px_rgba(199,255,26,0.7)] motion-safe:animate-pulse"
          : ""
      }`}
      style={{
        width: size,
        height: size,
      }}
    />
  )
}
