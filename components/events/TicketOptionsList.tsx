// components/events/TicketOptionsList.tsx
//
// Every ticket type of an event, listed on its home card (cheapest first), so
// the buyer sees all the options at a glance. Clicking the card opens the event
// page, where each type can be bought.

import {
  useFormatter,
  useTranslations,
} from "next-intl"

import type {
  TicketOption,
  TicketTockEvent,
} from "@/types/event"

const MAX_ROWS = 4

interface TicketOptionsListProps {
  options: TicketOption[]
  currency: TicketTockEvent["currency"]
  size?: "card" | "featured"
}

export function TicketOptionsList({
  options,
  currency,
  size = "card",
}: TicketOptionsListProps) {
  const t =
    useTranslations("Event.ticketOptions")

  const format =
    useFormatter()

  function formatPrice(
    amount: number,
  ) {
    return format.number(
      amount,
      {
        style: "currency",
        currencyDisplay: "code",
        currency,
        maximumFractionDigits: 0,
      },
    )
  }

  const shown =
    options.slice(0, MAX_ROWS)

  const hidden =
    options.length - shown.length

  const featured =
    size === "featured"

  return (
    <div className={featured ? "w-full min-w-[16rem] sm:w-72" : "w-full"}>
      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/60">
        {t("title", { count: options.length })}
      </p>

      <ul className="mt-2 divide-y divide-white/5 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
        {shown.map((option) => {
          const available =
            option.salesStatus === "on_sale"

          return (
            <li
              key={option.id}
              className="flex items-center justify-between gap-3 px-3 py-2"
            >
              <span
                className={`min-w-0 line-clamp-2 break-words font-semibold ${featured ? "text-sm" : "text-xs"} ${available ? "text-white" : "text-white/50"}`}
              >
                {option.name}
              </span>

              <span className="flex shrink-0 flex-col items-end">
                {available &&
                  option.currentPrice < option.originalPrice && (
                    <span className="text-[10px] text-white/50 line-through">
                      {formatPrice(option.originalPrice)}
                    </span>
                  )}

                {available ? (
                  <span
                    className={`font-bold text-[#c7ff1a] ${featured ? "text-base" : "text-sm"}`}
                  >
                    {formatPrice(option.currentPrice)}
                  </span>
                ) : (
                  <span className="text-[11px] font-semibold text-white/50">
                    {option.salesStatus === "coming_soon"
                      ? t("comingSoon")
                      : t("ended")}
                  </span>
                )}
              </span>
            </li>
          )
        })}

        {hidden > 0 && (
          <li className="px-3 py-2 text-[11px] font-semibold text-white/60">
            {t("more", { count: hidden })}
          </li>
        )}
      </ul>
    </div>
  )
}
