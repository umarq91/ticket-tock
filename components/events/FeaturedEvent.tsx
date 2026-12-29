// components/events/FeaturedEvent.tsx

import Link from "next/link"
import {
  ArrowRight,
  CalendarDays,
  CarFront,
  ChevronDown,
  Clock3,
  ExternalLink,
  MapPin,
  Navigation,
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
import { EventStartCountdown } from "./EventStartCountdown"
import { CategoryBadge } from "./CategoryBadge"
import { CategoryCover } from "./CategoryCover"
import { TicketOptionsList } from "./TicketOptionsList"
import { isDefaultCover } from "@/lib/events/isDefaultCover"

interface FeaturedEventProps {
  event: TicketTockEvent
}

export function FeaturedEvent({
  event,
}: FeaturedEventProps) {
  const t =
    useTranslations("Event")

  const categoryT =
    useTranslations(
      "EventCategories",
    )

  const format =
    useFormatter()

  const uberClientId =
    process.env
      .NEXT_PUBLIC_UBER_CLIENT_ID

  const uberUrl =
    uberClientId &&
      event.latitude !== null &&
      event.longitude !== null
      ? createUberUrl({
        clientId:
          uberClientId,

        venueName:
          event.venue,

        address:
          event.location,

        latitude:
          event.latitude,

        longitude:
          event.longitude,
      })
      : null

  const directionsUrl =
    event.latitude !== null &&
      event.longitude !== null
      ? createGoogleDirectionsUrl({
        latitude:
          event.latitude,

        longitude:
          event.longitude,
      })
      : null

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
    <section
      aria-label={t(
        "featuredEvent",
      )}
      className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8"
    >
      <div

        className="relative min-h-[440px] overflow-hidden rounded-[28px] border border-white/10 bg-cover bg-center md:min-h-[500px]"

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
            automatic cover, whose name and date the card shows anyway. */}
        {defaultCover && (
          <CategoryCover
            category={event.category}
            iconClassName="h-64 w-64 md:h-96 md:w-96"
            iconOpacity={0.45}
          />
        )}

        <div className="absolute inset-0 bg-gradient-to-r from-black via-black/75 to-black/15" />

        <div className="absolute inset-0 bg-gradient-to-t from-[#08090b] via-transparent to-black/20" />

        {/* The whole card opens the event, like the other cards. Buttons
            inside (directions, Uber, Get tickets) still work on their own;
            "Get tickets" is the keyboard and screen reader way in. */}
        <Link
          href={`/events/${event.slug}?tier=${event.ticketTierId}`}
          aria-hidden="true"
          tabIndex={-1}
          className="absolute inset-0 z-[5]"
        />

        <div
          className="pointer-events-none relative z-10 flex min-h-[440px] items-end px-6 py-9 md:min-h-[500px] md:px-12 md:py-10"
        >
          <div className="w-full max-w-5xl">
            <div className="mb-5 flex flex-wrap items-center gap-3">
              <CategoryBadge
                category={event.category}
                label={categoryT(event.category)}
                className="px-3 py-1.5 text-xs"
              />

              {event.discountPercentage >
                0 && (
                  <span className="rounded-full bg-[#c7ff1a] px-3 py-1.5 text-xs font-bold text-black shadow-[0_0_25px_rgba(199,255,26,0.35)]">
                    {t(
                      "discountNow",
                      {
                        percentage:
                          event.discountPercentage,
                      },
                    )}
                  </span>
                )}
            </div>

            <div className="mb-5">
              {event.salesStatus ===
                "coming_soon" ? (
                <>
                  <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-white/60">
                    {t(
                      "salesComingSoon",
                    )}
                  </p>

                  {event.salesStartAt && (
                    <div className="flex items-center gap-2 text-[#c7ff1a]">
                      <Clock3
                        aria-hidden="true"
                        className="h-5 w-5 shrink-0"
                      />

                      <span className="text-xl font-bold">
                        {t(
                          "salesOpen",
                        )}{" "}

                        <LocalDateTime
                          value={
                            event.salesStartAt
                          }
                        />
                      </span>
                    </div>
                  )}

                  <p className="mt-2 max-w-md text-xs leading-5 text-white/75">
                    {t(
                      "salesComingSoonDescription",
                    )}
                  </p>
                </>
              ) : event.salesStatus ===
                "sales_ended" ? (
                <>
                  <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-white/60">
                    {t(
                      "salesEnded",
                    )}
                  </p>

                  <p className="max-w-md text-xs leading-5 text-white/75">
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
                    <p className="max-w-md text-xs leading-5 text-white/75">
                      {t(
                        "priceExplanation",
                      )}
                    </p>
                  ) : event.pricingStatus ===
                    "final_price" ? (
                    <>
                      <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-[#c7ff1a]">
                        {t("finalPrice")}
                      </p>

                      <p className="max-w-md text-xs leading-5 text-white/75">
                        {t(
                          "finalPriceDescription",
                        )}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-white/60">
                        {t("fixedPrice")}
                      </p>

                      <p className="max-w-md text-xs leading-5 text-white/75">
                        {t(
                          "fixedPriceDescription",
                        )}
                      </p>
                    </>
                  )}
                </>
              )}
            </div>



            {event.salesStatus === "on_sale" &&
              event.pricingStatus === "scheduled" &&
              event.nextPriceDropAt &&
              event.lastPriceChangeAt && (
                <div className="mb-7 w-full max-w-[560px]">
                  <PriceDropCountdown
                    target={event.nextPriceDropAt}
                    lastPriceChangeAt={event.lastPriceChangeAt}
                    variant="featured"
                  // previewSeconds={5}
                  />
                </div>
              )}


            <h1 className="text-3xl font-black leading-[1.05] tracking-[-0.035em] text-white drop-shadow-lg sm:text-4xl md:text-5xl">
              {event.title}
            </h1>


            {!ticketOptions && (
              <p className="mt-3 text-lg font-semibold text-[#c7ff1a]">
                {event.ticketName}
              </p>
            )}


            <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div className="flex min-w-0 flex-col gap-4 lg:max-w-[55%]">
                <div className="flex flex-col gap-3 text-sm text-white/70 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6 sm:gap-y-3">
                  <span className="flex items-center gap-2">
                    <CalendarDays
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 text-[#c7ff1a]"
                    />
                    {event.dateLabel}
                  </span>

                  <span className="flex min-w-0 items-start gap-2">
                    <MapPin
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#c7ff1a]"
                    />

                    <span>
                      {event.venue}, {event.location}

                      {event.distanceLabel && (
                        <span className="ml-2 font-semibold text-[#c7ff1a]">
                          · {event.distanceLabel}
                        </span>
                      )}

                    </span>
                  </span>
                </div>

                {(uberUrl || directionsUrl) && (
                  <div className="pointer-events-auto relative z-20 flex w-fit items-stretch">
                    {uberUrl && (
                      <a
                        href={uberUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex min-h-10 items-center gap-2 border border-white/15 bg-black/40 px-4 py-2 text-xs font-bold text-white backdrop-blur-md transition hover:border-white/30 hover:bg-white hover:text-black ${directionsUrl
                          ? "rounded-l-full border-r-0"
                          : "rounded-full"
                          }`}
                      >
                        <CarFront
                          aria-hidden="true"
                          className="h-4 w-4"
                        />
                        {t("uber.action")}
                        <ExternalLink
                          aria-hidden="true"
                          className="h-3.5 w-3.5"
                        />
                      </a>
                    )}

                    {directionsUrl && uberUrl && (
                      <details className="group relative">
                        <summary
                          aria-label={t("directions.menuLabel")}
                          className="flex h-full min-h-10 cursor-pointer list-none items-center justify-center rounded-r-full border border-white/15 bg-black/40 px-3 text-white transition hover:border-white/30 hover:bg-white hover:text-black [&::-webkit-details-marker]:hidden"
                        >
                          <ChevronDown
                            aria-hidden="true"
                            className="h-4 w-4 transition-transform group-open:rotate-180"
                          />
                        </summary>

                        <div className="absolute bottom-full left-0 z-30 mb-2 w-52 overflow-hidden rounded-2xl border border-white/15 bg-[#111316]/95 p-1.5 shadow-2xl backdrop-blur-xl sm:left-auto sm:right-0">
                          <a
                            href={directionsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-bold text-white transition hover:bg-white/10"
                          >
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white">
                              <Navigation className="h-5 w-5 text-black" />
                            </span>

                            <span className="min-w-0 flex-1">
                              <span className="block text-xs font-bold">
                                {t("directions.action")}
                              </span>
                              <span className="mt-0.5 block text-[10px] font-medium text-white/75">
                                {t("directions.googleMaps")}
                              </span>
                            </span>

                            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-white/70" />
                          </a>
                        </div>
                      </details>
                    )}

                    {directionsUrl && !uberUrl && (
                      <a
                        href={directionsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/15 bg-black/40 px-4 py-2 text-xs font-bold text-white backdrop-blur-md transition hover:border-white/30 hover:bg-white hover:text-black"
                      >
                        <Navigation
                          aria-hidden="true"
                          className="h-4 w-4"
                        />
                        {t("directions.action")}
                        <ExternalLink
                          aria-hidden="true"
                          className="h-3.5 w-3.5"
                        />
                      </a>
                    )}

                  </div>
                )}
              </div>

              <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-end lg:gap-5">

                {ticketOptions ? (
                  <TicketOptionsList
                    options={ticketOptions}
                    currency={event.currency}
                    size="featured"
                  />
                ) : (
                <div>
                  {event.currentPrice < event.originalPrice && (
                    <p className="text-sm text-white/75 line-through">
                      {formatPrice(event.originalPrice)}
                    </p>
                  )}

                  <p className="mt-1 text-3xl font-bold text-[#c7ff1a]">
                    {formatPrice(event.currentPrice)}
                  </p>


                  {event.totalTicketsQuantity > 0 &&
                    event.discountedTicketsRemaining / event.totalTicketsQuantity < 0.1 && (
                      <p className="mt-1 text-xs font-semibold text-orange-300">
                        {t("discountedTicketsRemaining", {
                          count: event.discountedTicketsRemaining,
                        })}
                      </p>
                    )}

                </div>
                )}

                <Link
                  href={`/events/${event.slug}?tier=${event.ticketTierId}`}
                  aria-label={
                    event.salesStatus === "on_sale"
                      ? t("lockInPriceFor", {
                        title: event.title,
                      })
                      : t("viewEvent", {
                        title: event.title,
                      })
                  }
                  className="pointer-events-auto group inline-flex min-h-12 w-fit shrink-0 items-center justify-center gap-2.5 self-start rounded-full bg-[#c7ff1a] px-6 py-3 font-black text-black shadow-[0_6px_24px_rgba(199,255,26,0.18)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-[#d5ff52] hover:shadow-[0_8px_30px_rgba(199,255,26,0.3)] sm:self-end"
                >
                  <Ticket
                    aria-hidden="true"
                    className="h-4 w-4"
                  />

                  <span>
                    {event.salesStatus === "on_sale"
                      ? t("lockInPrice")
                      : t("viewEventAction")}
                  </span>

                  <ArrowRight
                    aria-hidden="true"
                    className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1"
                  />
                </Link>
              </div>
            </div>

          </div>
        </div>
      </div>
    </section >
  )
}

interface CreateUberUrlInput {
  clientId: string
  venueName: string
  address: string
  latitude: number
  longitude: number
}

function createUberUrl({
  clientId,
  venueName,
  address,
  latitude,
  longitude,
}: CreateUberUrlInput) {
  const destination =
    JSON.stringify({
      latitude,
      longitude,

      addressLine1:
        venueName,

      addressLine2:
        address,
    })

  const parameters =
    new URLSearchParams({
      client_id:
        clientId,

      pickup:
        "my_location",

      "drop[0]":
        destination,
    })

  return (
    "https://m.uber.com/looking?" +
    parameters.toString()
  )
}

interface CreateGoogleDirectionsUrlInput {
  latitude: number
  longitude: number
}

function createGoogleDirectionsUrl({
  latitude,
  longitude,
}: CreateGoogleDirectionsUrlInput) {
  const parameters =
    new URLSearchParams({
      api: "1",

      destination:
        `${latitude},${longitude}`,

      travelmode:
        "driving",

      dir_action:
        "navigate",
    })

  return (
    "https://www.google.com/maps/dir/?" +
    parameters.toString()
  )
}