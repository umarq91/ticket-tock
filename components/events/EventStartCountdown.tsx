"use client"

import {
  useEffect,
  useState,
} from "react"
import {
  CalendarClock,
} from "lucide-react"
import {
  useTranslations,
} from "next-intl"

interface EventStartCountdownProps {
  target: string
}

function calculateCountdown(
  target: string,
) {
  const remainingSeconds =
    Math.max(
      0,
      Math.floor(
        (
          new Date(
            target,
          ).getTime() -
          Date.now()
        ) / 1000,
      ),
    )

  const days =
    Math.floor(
      remainingSeconds /
      (
        24 *
        60 *
        60
      ),
    )

  const hours =
    Math.floor(
      remainingSeconds /
      3600,
    )

  const minutes =
    Math.floor(
      (
        remainingSeconds %
        3600
      ) / 60,
    )

  const seconds =
    remainingSeconds %
    60

  return {
    expired:
      remainingSeconds === 0,

    remainingSeconds,

    days,

    clockLabel: [
      hours,
      minutes,
      seconds,
    ]
      .map(
        (value) =>
          value
            .toString()
            .padStart(
              2,
              "0",
            ),
      )
      .join(":"),
  }
}

function getStartUrgency(
  remainingSeconds: number,
) {
  if (
    remainingSeconds <=
    2 * 60 * 60
  ) {
    return {
      container:
        "border-red-400/30 bg-red-500/10",

      label:
        "text-red-300",

      value:
        "text-red-200",

      icon:
        "bg-red-400/15 text-red-300",

      animate: true,
    }
  }

  if (
    remainingSeconds <=
    24 * 60 * 60
  ) {
    return {
      container:
        "border-orange-400/25 bg-orange-400/10",

      label:
        "text-orange-300",

      value:
        "text-orange-200",

      icon:
        "bg-orange-400/15 text-orange-300",

      animate: true,
    }
  }

  if (
    remainingSeconds <=
    3 * 24 * 60 * 60
  ) {
    return {
      container:
        "border-yellow-300/20 bg-yellow-300/[0.07]",

      label:
        "text-yellow-200",

      value:
        "text-yellow-100",

      icon:
        "bg-yellow-300/10 text-yellow-200",

      animate: false,
    }
  }

  return {
    container:
      "border-sky-300/20 bg-sky-300/[0.07]",

    label:
      "text-sky-300",

    value:
      "text-white",

    icon:
      "bg-sky-300/10 text-sky-300",

    animate: false,
  }
}

export function EventStartCountdown({
  target,
}: EventStartCountdownProps) {
  const t =
    useTranslations(
      "Event",
    )

  const [
    countdown,
    setCountdown,
  ] = useState(() =>
    calculateCountdown(
      target,
    ),
  )

  useEffect(() => {
    function updateCountdown() {
      setCountdown(
        calculateCountdown(
          target,
        ),
      )
    }

    updateCountdown()

    const interval =
      window.setInterval(
        updateCountdown,
        1000,
      )

    return () => {
      window.clearInterval(
        interval,
      )
    }
  }, [
    target,
  ])

  const urgency =
    getStartUrgency(
      countdown
        .remainingSeconds,
    )

  return (
    <div
      role="timer"
      aria-live="polite"
      className={`rounded-2xl border px-5 py-5 transition-colors duration-500 ${urgency.container}`}
    >
      <div className="flex items-center gap-4">
        <span
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${urgency.icon} ${urgency.animate
            ? "animate-pulse motion-reduce:animate-none"
            : ""
            }`}
        >
          <CalendarClock
            aria-hidden="true"
            className="h-6 w-6"
          />
        </span>

        <div>
          <p
            className={`text-sm font-black uppercase tracking-[0.16em] sm:text-base ${urgency.label}`}
          >
            {t(
              "eventStartsIn",
            )}
          </p>

          <p
            className={`mt-1 whitespace-nowrap text-4xl font-black leading-none tracking-tight tabular-nums sm:text-5xl ${urgency.value}`}
          >
            {countdown.expired
              ? t(
                "eventStarting",
              )
              : countdown
                .remainingSeconds >=
                24 * 60 * 60
                ? t(
                  "eventStartDays",
                  {
                    count:
                      countdown.days,
                  },
                )
                : countdown
                  .clockLabel}
          </p>
        </div>
      </div>
    </div>
  )
}