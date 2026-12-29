"use client"

// components/events/TicketStagesPanel.tsx
//
// The promoter picks how this event's prices work:
//  - TicketTock price drops (default): every ticket type is on sale at once
//    and prices can drop towards the event.
//  - Rising stages: ticket types open one after another, in the order they
//    were added, as each sells out (e.g. Preventa 50 at 8.000, then 50 at
//    10.000…). Prices and quantities can still be changed at any time.

import {
  LoaderCircle,
  TrendingDown,
  TrendingUp,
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

export function TicketStagesPanel({
  eventId,
  ticketStages,
}: {
  eventId: string
  ticketStages: boolean
}) {
  const t =
    useTranslations(
      "TicketStages",
    )

  const router =
    useRouter()

  const [
    stages,
    setStages,
  ] = useState(ticketStages)

  const [
    saving,
    setSaving,
  ] = useState(false)

  const [
    failed,
    setFailed,
  ] = useState(false)

  async function choose(
    value: boolean,
  ) {
    if (saving || value === stages) {
      return
    }

    setSaving(true)
    setFailed(false)

    try {
      const response =
        await fetch(
          `/api/promoter/events/${eventId}/ticket-stages`,
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              ticketStages: value,
            }),
          },
        )

      if (!response.ok) {
        throw new Error("save_failed")
      }

      setStages(value)
      router.refresh()
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  const options = [
    {
      value: false,
      icon: TrendingDown,
      color: "#c7ff1a",
      title: t("drops.title"),
      description: t("drops.description"),
    },
    {
      value: true,
      icon: TrendingUp,
      color: "#ff65d8",
      title: t("stages.title"),
      description: t("stages.description"),
    },
  ]

  return (
    <section className="mt-6 rounded-3xl border border-white/10 bg-[#111316] p-6">
      <div className="flex items-center gap-2">
        <h2 className="text-base font-extrabold text-white">
          {t("title")}
        </h2>

        {saving && (
          <LoaderCircle
            aria-hidden="true"
            className="h-4 w-4 animate-spin text-white/70"
          />
        )}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {options.map(option => {
          const selected =
            option.value === stages

          const Icon =
            option.icon

          return (
            <button
              key={String(option.value)}
              type="button"
              aria-pressed={selected}
              disabled={saving}
              onClick={() => choose(option.value)}
              className="flex items-start gap-3 rounded-2xl border-2 p-4 text-left transition disabled:cursor-wait"
              style={{
                borderColor: selected
                  ? option.color
                  : "rgba(255,255,255,0.12)",
                backgroundColor: selected
                  ? `${option.color}14`
                  : "transparent",
              }}
            >
              <Icon
                aria-hidden="true"
                className="mt-0.5 h-5 w-5 shrink-0"
                style={{ color: option.color }}
              />

              <span>
                <span
                  className="block text-sm font-black"
                  style={{
                    color: selected
                      ? option.color
                      : "#ffffff",
                  }}
                >
                  {option.title}
                </span>

                <span className="mt-1 block text-xs leading-5 text-white/82">
                  {option.description}
                </span>
              </span>
            </button>
          )
        })}
      </div>

      {stages && (
        <p className="mt-3 text-xs leading-5 text-white/75">
          {t("stages.howTo")}
        </p>
      )}

      {failed && (
        <p className="mt-3 text-xs font-semibold text-[#fca5a5]">
          {t("error")}
        </p>
      )}
    </section>
  )
}
