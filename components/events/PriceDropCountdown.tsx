"use client"

// The price-drop countdown on the home and directory cards.
//   compact (event cards): the TicketTock logo with a calm time (option B)
//   featured (the big featured event): Tock, ticket in hand, pulsing in a
//     ring that fills up to the drop (option C)
// The time is a date when the drop is days away, hours and minutes when it
// is hours away, and a live mm:ss only in the last hour
// (lib/events/countdownDisplay.ts). At zero the page reloads its data to
// show the new price.

import { useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { LoaderCircle } from "lucide-react"
import { useTranslations } from "next-intl"

import { useCurrentTime } from "@/lib/client/useCurrentTime"
import { countdownProgress } from "@/lib/events/countdownDisplay"

import {
  LogoBadge,
  TockCountdownBadge,
} from "./TockCountdownBadge"
import { useCountdownText } from "./useCountdownText"

interface PriceDropCountdownProps {
  target: string
  lastPriceChangeAt: string
  variant?: "compact" | "featured"
  previewSeconds?: number
}

export function PriceDropCountdown({
  target,
  lastPriceChangeAt,
  variant = "compact",
  previewSeconds,
}: PriceDropCountdownProps) {
  const router = useRouter()
  const t = useTranslations("Event")
  const countdownText = useCountdownText()

  const featured = variant === "featured"
  const lastRefreshAt = useRef(0)

  // Shared one-second clock (null on the server and during hydration).
  const clock = useCurrentTime()

  const targetTime = new Date(target).getTime()
  const targetIsValid = Number.isFinite(targetTime)

  const now =
    clock === null
      ? null
      : previewSeconds !== undefined
        ? targetTime - previewSeconds * 1000
        : clock

  const expired =
    now !== null &&
    targetIsValid &&
    targetTime <= now

  // When the countdown reaches zero, refresh the page data (to load the new
  // price) at most every 3 seconds while it stays at zero. A new target
  // resets the throttle.
  const refreshTarget = useRef(target)

  useEffect(() => {
    if (refreshTarget.current !== target) {
      refreshTarget.current = target
      lastRefreshAt.current = 0
    }

    if (!expired || clock === null) return

    const refreshAt = Date.now()

    if (refreshAt - lastRefreshAt.current >= 3000) {
      lastRefreshAt.current = refreshAt
      router.refresh()
    }
  }, [expired, clock, router, target])

  if (!targetIsValid) {
    return null
  }

  if (expired) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`flex items-center gap-3 rounded-2xl border border-[#c7ff1a]/30 bg-[#c7ff1a]/[0.08] ${
          featured ? "px-5 py-4" : "px-3 py-2.5"
        }`}
      >
        <LoaderCircle
          aria-hidden="true"
          className="h-5 w-5 shrink-0 animate-spin text-[#c7ff1a] motion-reduce:animate-none"
        />

        <p
          className={`font-black text-white ${
            featured ? "text-lg" : "text-sm"
          }`}
        >
          {t("priceUpdating")}
        </p>
      </div>
    )
  }

  const countdown =
    now === null
      ? null
      : countdownText(targetTime, now)

  const live = countdown?.stage === "live"

  const label = countdown?.label ?? t("nextPriceUpdate")
  const time = countdown?.time ?? "--"

  if (!featured) {
    return (
      <div
        className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 ${
          live
            ? "border-[#c7ff1a] bg-[#c7ff1a]/[0.07]"
            : "border-white/12 bg-[#111316]/80"
        }`}
      >
        <LogoBadge
          size={36}
          glow={live}
        />

        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.12em] text-white/75">
            {label}
          </p>

          <p
            role="timer"
            aria-live="off"
            className={`mt-0.5 truncate font-black leading-tight tabular-nums ${
              live
                ? "text-lg text-[#c7ff1a]"
                : "text-base text-white"
            }`}
          >
            {time}
          </p>
        </div>
      </div>
    )
  }

  const progress =
    now === null
      ? null
      : countdownProgress(
        new Date(lastPriceChangeAt).getTime(),
        targetTime,
        now,
      )

  return (
    <div
      className={`flex items-center gap-4 rounded-3xl border bg-[#111316]/85 px-4 py-3 backdrop-blur-md sm:gap-5 sm:px-5 ${
        live
          ? "border-[#c7ff1a] shadow-[0_0_34px_rgba(199,255,26,0.2)]"
          : "border-[#ff65d8]/45"
      }`}
    >
      <TockCountdownBadge
        progress={progress}
        stage={countdown?.stage ?? "date"}
        size={104}
      />

      <div className="min-w-0 flex-1">
        <p className="text-xs font-black uppercase tracking-[0.12em] text-white/80 sm:text-sm">
          {label}
        </p>

        <p
          role="timer"
          aria-live="off"
          className={`mt-1 font-black leading-tight tabular-nums ${
            live
              ? "text-3xl text-[#c7ff1a] sm:text-4xl"
              : "text-2xl text-white sm:text-3xl"
          }`}
        >
          {time}
        </p>

        <p className="mt-2 text-xs text-white/78">
          {t("priceUpdateCountdownDescription")}
        </p>
      </div>
    </div>
  )
}
