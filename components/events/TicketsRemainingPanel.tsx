"use client"

// Whether buyers see how many tickets are left (Cantina build list item 5).
// Hidden, shown, or "Few left" only under a number the promoter picks.

import {
  Eye,
  LoaderCircle,
} from "lucide-react"
import {
  useRouter,
} from "next/navigation"
import {
  useState,
} from "react"
import {
  useTranslations,
} from "next-intl"

import {
  DEFAULT_LOW_THRESHOLD,
  type TicketsRemainingDisplay,
} from "@/lib/events/ticketsRemaining"

const OPTIONS: TicketsRemainingDisplay[] = [
  "hidden",
  "shown",
  "low",
]

// TicketTock colours, one per choice, so neighbours never match.
const OPTION_COLORS = {
  hidden: {
    idle: "border-[#c7ff1a]/40 text-[#c7ff1a] hover:border-[#c7ff1a]",
    picked: "border-[#c7ff1a] bg-[#c7ff1a] text-black",
  },
  shown: {
    idle: "border-[#45dfff]/40 text-[#45dfff] hover:border-[#45dfff]",
    picked: "border-[#45dfff] bg-[#45dfff] text-black",
  },
  low: {
    idle: "border-[#ff65d8]/40 text-[#ff65d8] hover:border-[#ff65d8]",
    picked: "border-[#ff65d8] bg-[#ff65d8] text-black",
  },
} as const

export function TicketsRemainingPanel({
  eventId,
  display: initialDisplay,
  lowThreshold: initialThreshold,
}: {
  eventId: string
  display: TicketsRemainingDisplay
  lowThreshold: number | null
}) {
  const t =
    useTranslations(
      "TicketsRemainingSetting",
    )

  const router =
    useRouter()

  const [
    display,
    setDisplay,
  ] = useState(
    initialDisplay,
  )

  const [
    threshold,
    setThreshold,
  ] = useState(
    String(
      initialThreshold ??
      DEFAULT_LOW_THRESHOLD,
    ),
  )

  const [
    saving,
    setSaving,
  ] = useState(false)

  const [
    status,
    setStatus,
  ] = useState<
    "idle" | "saved" | "failed" | "invalid"
  >("idle")

  async function save(
    nextDisplay: TicketsRemainingDisplay,
    nextThreshold: string,
  ) {
    const lowThreshold =
      Number(nextThreshold)

    if (
      nextDisplay === "low" &&
      (
        !Number.isInteger(lowThreshold) ||
        lowThreshold < 1 ||
        lowThreshold > 1000
      )
    ) {
      setStatus("invalid")
      return
    }

    setSaving(true)
    setStatus("idle")

    try {
      const response =
        await fetch(
          `/api/promoter/events/${eventId}/tickets-remaining`,
          {
            method: "PATCH",
            headers: {
              "Content-Type":
                "application/json",
            },
            body: JSON.stringify({
              display:
                nextDisplay,
              ...(nextDisplay === "low"
                ? {
                  lowThreshold,
                }
                : {}),
            }),
          },
        )

      const data =
        (await response.json()) as {
          ok: boolean
        }

      if (
        !response.ok ||
        !data.ok
      ) {
        setStatus("failed")
        return
      }

      setDisplay(nextDisplay)
      setStatus("saved")
      router.refresh()
    } catch {
      setStatus("failed")
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="mt-6 rounded-3xl border border-white/10 bg-[#111316] p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#b46bff]/10 text-[#b46bff]">
          <Eye
            className="h-5 w-5"
            aria-hidden="true"
          />
        </span>

        <div className="min-w-0 flex-1">
          <h2 className="text-base font-extrabold text-white">
            {t("title")}
          </h2>

          <p className="mt-1 max-w-xl text-xs leading-5 text-white/82">
            {t("description")}
          </p>
        </div>

        {saving && (
          <LoaderCircle
            className="h-5 w-5 shrink-0 animate-spin text-white/70"
            aria-hidden="true"
          />
        )}
      </div>

      <div
        role="radiogroup"
        aria-label={t("title")}
        className="mt-5 flex flex-wrap gap-2"
      >
        {OPTIONS.map(
          (option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={
                display === option
              }
              disabled={saving}
              onClick={() =>
                void save(
                  option,
                  threshold,
                )
              }
              className={`inline-flex h-10 items-center rounded-full border px-5 text-sm font-black transition disabled:cursor-not-allowed disabled:opacity-50 ${
                display === option
                  ? OPTION_COLORS[option].picked
                  : OPTION_COLORS[option].idle
              }`}
            >
              {t(`options.${option}`)}
            </button>
          ),
        )}
      </div>

      {display === "low" && (
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label
            htmlFor={`low-threshold-${eventId}`}
            className="text-xs font-semibold text-white/82"
          >
            {t("thresholdLabel")}

            <input
              id={`low-threshold-${eventId}`}
              type="number"
              inputMode="numeric"
              min={1}
              max={1000}
              value={threshold}
              onChange={(event) =>
                setThreshold(
                  event.target.value,
                )
              }
              className="mt-2 block h-11 w-28 rounded-xl border border-white/10 bg-[#0b0c0e] px-4 text-sm text-white outline-none focus:border-[#c7ff1a]/60"
            />
          </label>

          <button
            type="button"
            disabled={saving}
            onClick={() =>
              void save(
                "low",
                threshold,
              )
            }
            className="h-11 rounded-full border border-[#45dfff]/50 px-5 text-sm font-black text-[#45dfff] transition hover:border-[#45dfff] disabled:opacity-50"
          >
            {t("saveThreshold")}
          </button>
        </div>
      )}

      <p
        role="status"
        className={`mt-4 text-sm font-semibold ${
          status === "failed" ||
          status === "invalid"
            ? "text-red-200"
            : "text-white/70"
        }`}
      >
        {status === "failed"
          ? t("failed")
          : status === "invalid"
            ? t("invalidThreshold")
            : t(`explain.${display}`, {
              threshold,
            })}
      </p>

      {status === "saved" && (
        <p className="mt-2 text-sm font-black text-[#c7ff1a]">
          {t("saved")}
        </p>
      )}
    </section>
  )
}
