"use client"

import {
  useTranslations,
} from "next-intl"

import {
  useCurrentTime,
} from "@/lib/client/useCurrentTime"

interface TicketCountdownProps {
  target: string
}

const MINUTE = 60
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

function pad(value: number) {
  return value
    .toString()
    .padStart(2, "0")
}

/**
 * Three ticking blocks to showtime: days/hours/minutes, or
 * hours/minutes/seconds on the final day.
 */
export function TicketCountdown({
  target,
}: TicketCountdownProps) {
  const t =
    useTranslations(
      "TicketsPage.countdown",
    )

  const now =
    useCurrentTime()

  const targetTime =
    new Date(target).getTime()

  // Server and first render: no clock yet, show placeholders.
  const remaining =
    now === null
      ? null
      : Math.max(
        0,
        Math.floor(
          (targetTime - now) / 1000,
        ),
      )

  if (remaining === 0) {
    return (
      <p className="text-lg font-black tracking-tight text-lime">
        {t("now")}
      </p>
    )
  }

  const finalDay =
    remaining !== null &&
    remaining < DAY

  const blocks =
    remaining === null
      ? [
        ["--", t("days")],
        ["--", t("hours")],
        ["--", t("minutes")],
      ]
      : finalDay
        ? [
          [pad(Math.floor(remaining / HOUR)), t("hours")],
          [pad(Math.floor((remaining % HOUR) / MINUTE)), t("minutes")],
          [pad(remaining % MINUTE), t("seconds")],
        ]
        : [
          [pad(Math.floor(remaining / DAY)), t("days")],
          [pad(Math.floor((remaining % DAY) / HOUR)), t("hours")],
          [pad(Math.floor((remaining % HOUR) / MINUTE)), t("minutes")],
        ]

  return (
    <div
      className="flex gap-1.5"
      role="timer"
      aria-label={t("label")}
    >
      {blocks.map(
        ([value, label]) => (
          <div
            key={label}
            className="min-w-14 py-1.5 text-center"
          >
            <div className="tt-mono text-3xl font-bold leading-8 tabular-nums text-lime">
              {value}
            </div>

            <div className="text-xs font-extrabold uppercase tracking-wide text-white/60">
              {label}
            </div>
          </div>
        ),
      )}
    </div>
  )
}
