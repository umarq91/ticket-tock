// components/events/EventCard.tsx

import Link from "next/link"
import {
  CalendarDays,
  Clock3,
  MapPin,
  Ticket,
} from "lucide-react"
import {
  useFormatter,
  useTranslations,
} from "next-intl"

import type {
  TicketTockEvent,
} from "@/types/event"
import { PriceDropCountdown } from "./PriceDropCountdown"
import { LocalDateTime } from "../date/LocalDateTime"
import { CategoryBadge } from "./CategoryBadge"
import { CategoryCover } from "./CategoryCover"
import { isDefaultCover } from "@/lib/events/isDefaultCover"
import { TicketOptionsList } from "./TicketOptionsList"

interface EventCardProps {
  event: TicketTockEvent
}

export function EventCard({
  event,
}: EventCardProps) {
  const t =
    useTranslations("Event")

  const categoryT =
    useTranslations(
      "EventCategories",
    )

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
        currency:
          event.currency,
        maximumFractionDigits: 0,
      },
    )
  }

  const defaultCover = isDefaultCover(event.image)

  const ticketOptions =
    event.ticketOptions &&
    event.ticketOptions.length > 1
      ? event.ticketOptions
      : null

  return (
    <Link
      href={`/events/${event.slug}?tier=${event.ticketTierId}`}
      aria-label={t(
        "viewEvent",
        {
          title: event.title,
        },
      )}
      className="group flex h-full min-h-[440px] flex-col overflow-hidden rounded-2xl border border-white/5 bg-[#111316] transition hover:-translate-y-1 hover:border-white/15 hover:bg-[#15181b]"
    >
      <div
        className="relative h-52 shrink-0 overflow-hidden bg-cover bg-center"
        style={
          defaultCover
            ? undefined
            : {
              backgroundImage:
                `url("${event.image}")`,
            }
        }
      >
        {/* No photo of its own: the category's artwork instead of the
            automatic cover, whose name and date the card shows below. */}
        {defaultCover && (
          <CategoryCover category={event.category} />
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-[#111316] via-black/15 to-transparent" />

        <div className="absolute left-3 right-3 top-3 flex items-start justify-between gap-2">
          <CategoryBadge
            category={event.category}
            label={categoryT(event.category)}
          />

          {event.discountPercentage >
            0 && (
              <span className="rounded-full bg-[#c7ff1a] px-3 py-1 text-xs font-bold text-black">
                {t("discount", {
                  percentage:
                    event.discountPercentage,
                })}
              </span>
            )}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="mb-4">
          {event.salesStatus ===
            "coming_soon" ? (
            <>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/75">
                {t(
                  "salesComingSoon",
                )}
              </p>

              {event.salesStartAt && (
                <div className="mt-1 flex items-center gap-2 text-[#c7ff1a]">
                  <Clock3
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0"
                  />

                  <span className="text-sm font-bold">
                    {t(
                      "salesOpen"
                    )}{" "}

                    <LocalDateTime
                      value={
                        event.salesStartAt
                      }
                    />
                  </span>
                </div>
              )}

              <p className="mt-1.5 text-[10px] leading-4 text-white/70">
                {t(
                  "salesComingSoonDescription",
                )}
              </p>
            </>
          ) : event.salesStatus ===
            "sales_ended" ? (
            <>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/75">
                {t(
                  "salesEnded",
                )}
              </p>

              <p className="mt-1.5 text-[10px] leading-4 text-white/70">
                {t(
                  "salesEndedDescription",
                )}
              </p>
            </>
          ) : (
            <>
              {event.pricingStatus ===
                "scheduled" &&
                event.nextPriceDropAt ? (
                <>

                  {event.lastPriceChangeAt && (
                    <PriceDropCountdown
                      target={event.nextPriceDropAt}
                      lastPriceChangeAt={event.lastPriceChangeAt}
                      variant="compact"
                    />
                  )}


                  <p className="mt-2 text-[10px] leading-4 text-white/70">
                    {t(
                      "priceExplanation",
                    )}
                  </p>
                </>
              ) : event.pricingStatus ===
                "final_price" ? (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#c7ff1a]">
                    {t(
                      "finalPrice",
                    )}
                  </p>

                  <p className="mt-1.5 text-[10px] leading-4 text-white/70">
                    {t(
                      "finalPriceDescription",
                    )}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/75">
                    {t(
                      "fixedPrice",
                    )}
                  </p>

                  <p className="mt-1.5 text-[10px] leading-4 text-white/70">
                    {t(
                      "fixedPriceDescription",
                    )}
                  </p>
                </>
              )}
            </>
          )}
        </div>

        <h3 className="line-clamp-2 text-xl font-bold leading-tight text-white">
          {event.title}
        </h3>

        {!ticketOptions && (
          <p className="mt-2 text-sm font-semibold text-[#c7ff1a]">
            {event.ticketName}
          </p>
        )}

        <div className="mt-4 space-y-2 text-xs text-white/80">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 shrink-0 text-white/70" />

            <span>
              {event.dateLabel}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-white/70" />

            <span className="truncate">
              {event.venue},{" "}
              {event.location}

              {event.distanceLabel && (
                <span className="ml-2 font-semibold text-[#c7ff1a]">
                  ·{" "}
                  {event.distanceLabel}
                </span>
              )}
            </span>
          </div>
        </div>

        {ticketOptions && (
          <div className="mt-4">
            <TicketOptionsList
              options={ticketOptions}
              currency={event.currency}
            />
          </div>
        )}

        <div className="mt-auto flex items-end justify-between gap-4 border-t border-white/5 pt-5">
          <div className="min-w-0">
            {!ticketOptions && event.currentPrice <
              event.originalPrice && (
                <p className="text-xs text-white/70 line-through">
                  {formatPrice(
                    event.originalPrice,
                  )}
                </p>
              )}

            {ticketOptions ? (
              <p className="text-xs font-semibold text-white/70">
                {t("ticketOptions.from", {
                  price: formatPrice(event.currentPrice),
                })}
              </p>
            ) : (
              <p className="mt-1 text-2xl font-bold text-[#c7ff1a]">
                {formatPrice(
                  event.currentPrice,
                )}
              </p>
            )}


            {event.totalTicketsQuantity > 0 &&
              event.discountedTicketsRemaining / event.totalTicketsQuantity < 0.1 && (
                <p className="mt-2 text-[11px] font-semibold text-orange-300">
                  {t("ticketsRemaining", {
                    count: event.discountedTicketsRemaining,
                  })}
                </p>
              )}

          </div>

          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/5 text-white transition group-hover:bg-[#c7ff1a] group-hover:text-black"
          >
            <Ticket className="h-4 w-4" />
          </span>
        </div>
      </div>
    </Link>
  )
}