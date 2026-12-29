"use client"

// The words for a calm countdown: a date when it is days away, hours and
// minutes when it is hours away, and a live mm:ss in the last hour.

import {
  useFormatter,
  useTranslations,
} from "next-intl"

import {
  countdownStage,
  hoursAndMinutes,
  minutesAndSeconds,
  type CountdownStage,
} from "@/lib/events/countdownDisplay"

export type CountdownKind =
  | "drop"
  | "salesClose"

export function useCountdownText() {
  const t =
    useTranslations(
      "PriceCountdown",
    )

  const format =
    useFormatter()

  return (
    target: number,
    now: number,
    kind: CountdownKind = "drop",
  ): {
    stage: CountdownStage
    label: string
    time: string
    secondsLeft: number
  } => {
    const secondsLeft =
      Math.max(
        0,
        Math.floor(
          (target - now) / 1000,
        ),
      )

    const stage =
      countdownStage(secondsLeft)

    if (stage === "date") {
      return {
        stage,
        secondsLeft,
        label:
          kind === "drop"
            ? t("nextDrop")
            : t("salesClose"),
        time:
          format.dateTime(
            new Date(target),
            {
              weekday: "short",
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            },
          ),
      }
    }

    return {
      stage,
      secondsLeft,
      label:
        kind === "drop"
          ? t("dropsIn")
          : t("salesCloseIn"),
      time:
        stage === "hours"
          ? t(
            "hoursMinutes",
            hoursAndMinutes(secondsLeft),
          )
          : minutesAndSeconds(secondsLeft),
    }
  }
}
