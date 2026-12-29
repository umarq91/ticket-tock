import type {
  Metadata,
} from "next"
import { eventCoverUrl } from "@/lib/events/defaultCover"
import Link from "next/link"
import Image from "next/image"
import {
  CalendarDays,
  CarFront,
  ChevronDown,
  Clock3,
  ExternalLink,
  FolderOpen,
  History,
  MapPin,
  QrCode,
  RotateCcw,
  TicketIcon,
} from "lucide-react"
import {
  getFormatter,
  getLocale,
  getTranslations,
} from "next-intl/server"

import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
  dbConnect,
} from "@/lib/dbConnect"
import Event from "@/models/Event"
import Ticket from "@/models/Ticket"
import TicketTier from "@/models/TicketTier"
import Order from "@/models/Order"
import { TicketResaleControls } from "@/components/resale/TicketResaleControls"
import { PRIMARY_TICKETING_ENABLED, RESALE_ENABLED } from "@/lib/features"
import { TicketCountdown } from "@/components/tickets/TicketCountdown"
import { Handoff, TabPill } from "@/components/motion"
import { getResalePricingSummaries } from "@/lib/pricing/resalePriceDrops"
import ResaleListing from "@/models/ResaleListing"

export const dynamic =
  "force-dynamic"

type TicketView =
  | "active"
  | "refunds"
  | "past"

interface TicketsPageProps {
  searchParams: Promise<{
    view?: string
  }>
}

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "TicketsPage",
    )

  return {
    title:
      t("metadata.title"),

    description:
      t(
        "metadata.description",
      ),

    robots: {
      index: false,
      follow: false,
    },
  }
}

export default async function TicketsPage({
  searchParams,
}: TicketsPageProps) {
  const [
    user,
    t,
    format,
    locale,
    {
      view:
      requestedView,
    },
  ] = await Promise.all([
    requireCurrentUser(),

    getTranslations(
      "TicketsPage",
    ),

    getFormatter(),

    getLocale(),

    searchParams,
  ])

  const selectedView:
    TicketView =
    requestedView ===
      "refunds" ||
      requestedView ===
      "past"
      ? requestedView
      : "active"

  await dbConnect()

  const tickets =
    await Ticket.find({
      customerId:
        user.id,
    })
      .sort({
        issuedAt: -1,
      })
      .lean()

  const eventIds = [
    ...new Set(
      tickets.map(
        (ticket) =>
          ticket.eventId.toString(),
      ),
    ),
  ]

  const tierIds = [
    ...new Set(
      tickets.map(
        (ticket) =>
          ticket.ticketTierId.toString(),
      ),
    ),
  ]

  const orderIds = [
    ...new Set(
      tickets.map(
        (ticket) =>
          ticket.orderId.toString(),
      ),
    ),
  ]

  const [
    events,
    tiers,
    orders,
    resaleListings,
  ] = await Promise.all([
    Event.find({
      _id: {
        $in:
          eventIds,
      },
    })
      .select(
        [
          "slug",
          "content",
          "startsAt",
          "endsAt",
          "timezone",
          "location",
          "coverImage",
        ].join(" "),
      )
      .lean(),

    TicketTier.find({
      _id: {
        $in:
          tierIds,
      },
    })
      .select(
        "content",
      )
      .lean(),

    Order.find({
      _id: {
        $in:
          orderIds,
      },
    })
      .select(
        "currency items.unitPrice",
      )
      .lean(),

    ResaleListing.find({
      ticketId: {
        $in:
          tickets.map(
            (ticket) =>
              ticket._id,
          ),
      },

      status: {
        $in: [
          "active",
          "reserved",
        ],
      },
    })
      .select(
        [
          "ticketId",
          "status",
          "currentPrice",
          "minimumPrice",
        ].join(" "),
      )
      .lean(),
  ])

  const eventMap =
    new Map(
      events.map(
        (event) => [
          event._id.toString(),
          event,
        ],
      ),
    )

  const tierMap =
    new Map(
      tiers.map(
        (tier) => [
          tier._id.toString(),
          tier,
        ],
      ),
    )

  const orderMap =
    new Map(
      orders.map(
        (order) => [
          order._id.toString(),
          order,
        ],
      ),
    )

  const resaleListingMap =
    new Map(
      resaleListings.map(
        (listing) => [
          listing.ticketId.toString(),
          listing,
        ],
      ),
    )

  // The seller's price-drop strategy for each listing, if any.
  const resalePricing =
    await getResalePricingSummaries({
      kind: "tickettock",
      listings:
        resaleListings,
    })

  const now =
    new Date()

  const uberClientId =
    process.env
      .NEXT_PUBLIC_UBER_CLIENT_ID

  const ticketItems =
    tickets.map(
      (ticket) => {
        const event =
          eventMap.get(
            ticket.eventId.toString(),
          )

        const tier =
          tierMap.get(
            ticket.ticketTierId.toString(),
          )

        const order =
          orderMap.get(
            ticket.orderId.toString(),
          )

        const orderItem =
          order?.items?.[
          ticket.orderItemIndex
          ]

        const acquisitionPrice =
          typeof ticket
            .acquisitionPrice ===
            "number" &&
            Number.isSafeInteger(
              ticket.acquisitionPrice,
            ) &&
            ticket.acquisitionPrice >
            0
            ? ticket.acquisitionPrice
            : typeof orderItem
              ?.unitPrice ===
              "number" &&
              Number.isSafeInteger(
                orderItem.unitPrice,
              ) &&
              orderItem.unitPrice >
              0
              ? orderItem.unitPrice
              : null

        const eventContent =
          locale === "pt-BR"
            ? event?.content?.pt ??
            event?.content?.es ??
            event?.content?.en
            : locale === "en"
              ? event?.content?.en ??
              event?.content?.es ??
              event?.content?.pt
              : event?.content?.es ??
              event?.content?.en ??
              event?.content?.pt

        const tierContent =
          locale === "pt-BR"
            ? tier?.content?.pt ??
            tier?.content?.es ??
            tier?.content?.en
            : locale === "en"
              ? tier?.content?.en ??
              tier?.content?.es ??
              tier?.content?.pt
              : tier?.content?.es ??
              tier?.content?.en ??
              tier?.content?.pt

        const eventHasPassed =
          event
            ? (
              event.endsAt ??
              event.startsAt
            ) <= now
            : true

        const resaleListing =
          resaleListingMap.get(
            ticket._id.toString(),
          )

        // Refunds in progress and completed refunds live together: someone
        // who was refunded comes here looking for their money.
        const isRefund =
          [
            "refund_requested",
            "refund_pending",
            "refunded",
            "disputed",
          ].includes(
            ticket.status,
          )

        const isPast =
          eventHasPassed ||
          [
            "used",
            "cancelled",
            "resold",
            "void",
          ].includes(
            ticket.status,
          )

        const view:
          TicketView =
          isRefund
            ? "refunds"
            : isPast
              ? "past"
              : "active"

        return {
          ticket,
          event,
          order,
          resaleListing,
          acquisitionPrice,
          view,

          eventTitle:
            eventContent?.title ??
            t("unknownEvent"),

          tierName:
            tierContent?.name ??
            t("unknownTier"),
        }
      },
    )

  const activeCount =
    ticketItems.filter(
      (item) =>
        item.view ===
        "active",
    ).length

  const refundCount =
    ticketItems.filter(
      (item) =>
        item.view ===
        "refunds",
    ).length

  const pastCount =
    ticketItems.filter(
      (item) =>
        item.view ===
        "past",
    ).length

  const visibleItems =
    ticketItems.filter(
      (item) =>
        item.view ===
        selectedView,
    )

  const groupMap =
    new Map<
      string,
      typeof visibleItems
    >()

  for (
    const item of
    visibleItems
  ) {
    const eventId =
      item.ticket.eventId.toString()

    const existing =
      groupMap.get(
        eventId,
      )

    if (existing) {
      existing.push(
        item,
      )
    } else {
      groupMap.set(
        eventId,
        [
          item,
        ],
      )
    }
  }

  const groups =
    [...groupMap.values()]
      .sort(
        (
          first,
          second,
        ) => {
          const firstDate =
            first[0]
              ?.event
              ?.startsAt
              ?.getTime() ??
            0

          const secondDate =
            second[0]
              ?.event
              ?.startsAt
              ?.getTime() ??
            0

          return selectedView ===
            "past"
            ? secondDate -
            firstDate
            : firstDate -
            secondDate
        },
      )

  const filters: {
    value: TicketView
    count: number
    icon:
    typeof TicketIcon
  }[] = [
      {
        value: "active",
        count:
          activeCount,
        icon:
          TicketIcon,
      },
      {
        value: "refunds",
        count:
          refundCount,
        icon:
          RotateCcw,
      },
      {
        value: "past",
        count:
          pastCount,
        icon:
          History,
      },
    ]

  return (
    <main className="relative min-h-[calc(100vh-4rem)] overflow-hidden bg-background">
      <div className="relative mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-lime">
          {t("title")}
        </p>

        <h1 className="tt-display mt-3 text-5xl leading-tight text-white sm:text-6xl">
          {t(
            `headline.${selectedView}.first`,
          )}
          <br />
          <span className="text-lime">
            {t(
              `headline.${selectedView}.second`,
            )}
          </span>
        </h1>

        {tickets.length ===
          0 ? (
          <div className="mt-10 border-y border-line py-14 text-center">
            <TicketIcon
              aria-hidden="true"
              className="mx-auto h-9 w-9 text-white/65"
            />

            <h2 className="mt-5 text-xl font-bold text-white">
              {t(
                "empty.title",
              )}
            </h2>

            <p className="mt-2 text-sm text-muted">
              {t(
                "empty.description",
              )}
            </p>

            <Link
              href={PRIMARY_TICKETING_ENABLED ? "/events" : "/resale"}
              className="tt-primary mt-6"
            >
              {t(
                "empty.action",
              )}
            </Link>
          </div>
        ) : (
          <>
            <div className="-mx-1 mt-7 overflow-x-auto px-1 pb-1">
              <TabPill
                label={t("viewsLabel")}
                value={selectedView}
                items={filters.map(
                  ({
                    value,
                    count,
                    icon: Icon,
                  }) => ({
                    value,
                    label: t(
                      `views.${value}`,
                    ),
                    href:
                      value ===
                        "active"
                        ? "/tickets"
                        : `/tickets?view=${value}`,
                    icon: <Icon aria-hidden className="h-4 w-4" />,
                    count:
                      count > 0
                        ? count
                        : undefined,
                  }),
                )}
              />
            </div>

            {groups.length ===
              0 ? (
              <div className="mt-8 border-t border-line px-6 py-14 text-center">
                <FolderOpen className="mx-auto h-10 w-10 text-lime" />

                <h2 className="mt-5 text-2xl font-black tracking-[-0.02em] text-white">
                  {t(
                    `viewEmpty.${selectedView}.title`,
                  )}
                </h2>

                <p className="mt-2 text-base text-white/85">
                  {t(
                    `viewEmpty.${selectedView}.description`,
                  )}
                </p>

                {/* Nothing upcoming: somewhere to go next. */}
                {selectedView === "active" && (
                  <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                    <Link
                      href={PRIMARY_TICKETING_ENABLED ? "/events" : "/resale"}
                      className="tt-primary"
                    >
                      {t("viewEmpty.active.browse")}
                    </Link>

                    {pastCount > 0 && (
                      <Link
                        href="/tickets?view=past"
                        className="tt-secondary"
                      >
                        {t("viewEmpty.active.seePast", {
                          count: pastCount,
                        })}
                      </Link>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <Handoff stagger className="mt-7 space-y-3">
                {groups.map(
                  (
                    group,
                    groupIndex,
                  ) => {
                    const firstItem =
                      group[0]

                    if (!firstItem) {
                      return null
                    }

                    const event =
                      firstItem.event

                    const uberUrl =
                      event &&
                        uberClientId
                        ? createUberUrl({
                          clientId:
                            uberClientId,

                          venueName:
                            event.location
                              .venueName,

                          address: [
                            event.location
                              .addressLine1,

                            event.location
                              .addressLine2,

                            event.location
                              .city,

                            event.location
                              .region,

                            event.location
                              .postalCode,

                            event.location
                              .country,
                          ]
                            .filter(Boolean)
                            .join(", "),

                          latitude:
                            event.location
                              .geo
                              .coordinates[1],

                          longitude:
                            event.location
                              .geo
                              .coordinates[0],
                        })
                        : null

                    const directionsUrl =
                      event
                        ? createGoogleDirectionsUrl({
                          latitude:
                            event.location
                              .geo
                              .coordinates[1],

                          longitude:
                            event.location
                              .geo
                              .coordinates[0],
                        })
                        : null

                    // The event closest to showtime gets the big neon card;
                    // everything after it is a compact list.
                    const isHero =
                      selectedView ===
                        "active" &&
                      groupIndex === 0 &&
                      Boolean(event)

                    const showListHeading =
                      selectedView ===
                        "active" &&
                      groupIndex === 1

                    return (
                      <div
                        key={
                          firstItem.ticket.eventId.toString()
                        }
                      >
                      {showListHeading && (
                        <h2 className="mb-1 mt-4 text-xs font-extrabold uppercase tracking-[0.12em] text-white/60">
                          {t("alsoOnTheClock")}
                        </h2>
                      )}

                      <details
                        className={
                          isHero
                            ? "group relative overflow-hidden border-y border-line"
                            : "group relative border-b border-line open:bg-surface hover:bg-white/[0.035]"
                        }
                      >
                        {isHero && event ? (
                          <summary className="block cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                            <div className="relative h-32 overflow-hidden sm:h-48">
                              <Image
                                fill
                                unoptimized
                                src={eventCoverUrl(event)}
                                alt=""
                                className="object-cover object-center"
                              />
                              <span className="absolute left-4 top-4 bg-black px-3 py-1 text-xs font-bold uppercase tracking-wider text-lime">
                                {t("nextUp")}
                              </span>
                            </div>

                            <div className="space-y-3 py-5">
                              <h2 className="tt-display wrap-anywhere text-4xl leading-tight text-white sm:text-5xl">
                                {firstItem.eventTitle}
                              </h2>
                              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/80">
                                <span className="flex items-center gap-1.5">
                                  <CalendarDays aria-hidden="true" className="h-4 w-4" />
                                  {format.dateTime(
                                    event.startsAt,
                                    {
                                      weekday: "short",
                                      day: "numeric",
                                      month: "short",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                      timeZone:
                                        event.timezone,
                                    },
                                  )}
                                </span>

                                <span className="flex items-center gap-1.5">
                                  <MapPin aria-hidden="true" className="h-4 w-4" />
                                  {event.location.venueName}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-end justify-between gap-3">
                                <TicketCountdown
                                  target={event.startsAt.toISOString()}
                                />

                                <p className="text-right text-sm font-bold text-white/60">
                                  {t(
                                    "eventTicketCount",
                                    {
                                      count:
                                        group.length,
                                    },
                                  )}
                                </p>
                              </div>

                              <div aria-hidden="true" className="border-t border-line" />

                              <div className="grid">
                                <span className="tt-primary">
                                  <QrCode aria-hidden="true" className="h-[18px] w-[18px]" />
                                  <span className="group-open:hidden">
                                    {t("showTickets")}
                                  </span>
                                  <span className="hidden group-open:inline">
                                    {t("hideTickets")}
                                  </span>
                                </span>

                              </div>
                            </div>
                          </summary>
                        ) : (
                        <summary className="flex cursor-pointer list-none items-center gap-3 py-5 sm:gap-6 sm:px-3 [&::-webkit-details-marker]:hidden">
                          {event && (
                            <time
                              dateTime={event.startsAt.toISOString()}
                              className="tt-mono w-20 shrink-0 border-r border-line pr-3 uppercase sm:w-32"
                            >
                              <span className="block text-xs sm:text-sm">
                                {format.dateTime(event.startsAt, {
                                  dateStyle: "medium",
                                  timeZone: event.timezone,
                                })}
                              </span>
                              <span className="mt-1 block text-xl text-lime sm:text-3xl">
                                {format.dateTime(event.startsAt, {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                  hourCycle: "h23",
                                  timeZone: event.timezone,
                                })}
                              </span>
                            </time>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-md bg-lime/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-lime">
                                {t(
                                  "eventTicketCount",
                                  {
                                    count:
                                      group.length,
                                  },
                                )}
                              </span>

                              {selectedView ===
                                "refunds" &&
                                group.some(
                                  (item) =>
                                    item.ticket.status !==
                                    "refunded",
                                ) && (
                                  <span className="rounded-md bg-amber-400/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-300">
                                    {t(
                                      "needsAttention",
                                    )}
                                  </span>
                                )}
                            </div>

                            <h2 className="tt-display mt-2 wrap-anywhere text-2xl text-white sm:text-3xl">
                              {
                                firstItem.eventTitle
                              }
                            </h2>

                            {event && (
                              <p className="mt-1.5 wrap-anywhere text-sm text-muted">
                                {event.location.venueName}, {event.location.city}
                              </p>
                            )}
                          </div>

                          <ChevronDown className="h-5 w-5 shrink-0 text-white/70 transition group-open:rotate-180 group-open:text-lime" />
                        </summary>
                        )}

                        <div className="border-t border-white/10 p-5 sm:p-6">
                          {selectedView ===
                            "active" &&
                            (uberUrl ||
                              directionsUrl) && (
                              <div className="relative z-20 mb-5 flex flex-col gap-3 rounded-md border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                  <p className="font-bold text-white">
                                    {t(
                                      "uber.title",
                                    )}
                                  </p>

                                  <p className="mt-1 text-xs leading-5 text-muted">
                                    {t(
                                      "uber.description",
                                      {
                                        venue:
                                          event
                                            ?.location
                                            .venueName ??
                                          "",
                                      },
                                    )}
                                  </p>
                                </div>

                                <div className="flex w-fit shrink-0 items-stretch">
                                  {uberUrl && (
                                    <a
                                      href={
                                        uberUrl
                                      }
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className={`inline-flex h-11 items-center justify-center gap-2 bg-white px-5 text-sm font-bold text-black transition hover:bg-white/85 ${directionsUrl
                                        ? "rounded-l-md"
                                        : "rounded-md"
                                        }`}
                                    >
                                      <CarFront
                                        aria-hidden="true"
                                        className="h-4 w-4"
                                      />

                                      {t(
                                        "uber.action",
                                      )}

                                      <ExternalLink
                                        aria-hidden="true"
                                        className="h-3.5 w-3.5"
                                      />
                                    </a>
                                  )}

                                  {uberUrl &&
                                    directionsUrl && (
                                      <details className="group/travel relative">
                                        <summary
                                          aria-label={t(
                                            "directions.menuLabel",
                                          )}
                                          className="flex h-11 cursor-pointer list-none items-center justify-center rounded-r-md border-l border-black/10 bg-white px-3 text-black transition hover:bg-white/85 [&::-webkit-details-marker]:hidden"
                                        >
                                          <ChevronDown
                                            aria-hidden="true"
                                            className="h-4 w-4 transition group-open/travel:rotate-180"
                                          />
                                        </summary>

                                        <div className="absolute bottom-full right-0 z-50 mb-2 w-56 overflow-hidden rounded-md border border-white/15 bg-surface/95 p-1.5 shadow-lg">
                                          <a
                                            href={
                                              directionsUrl
                                            }
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="group/maps flex items-center gap-3 rounded-md px-3 py-2.5 text-white transition hover:bg-white/10"
                                          >
                                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white shadow-sm transition group-hover/maps:scale-105">
                                              <GoogleMapsPinIcon />
                                            </span>

                                            <span className="min-w-0 flex-1">
                                              <span className="block text-xs font-bold">
                                                {t(
                                                  "directions.action",
                                                )}
                                              </span>

                                              <span className="mt-0.5 block text-xs font-medium text-muted">
                                                {t(
                                                  "directions.googleMaps",
                                                )}
                                              </span>
                                            </span>

                                            <ExternalLink
                                              aria-hidden="true"
                                              className="h-3.5 w-3.5 shrink-0 text-white/70 transition group-hover/maps:text-white"
                                            />
                                          </a>
                                        </div>
                                      </details>
                                    )}

                                  {!uberUrl &&
                                    directionsUrl && (
                                      <a
                                        href={
                                          directionsUrl
                                        }
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-white px-4 text-sm font-bold text-black transition hover:bg-white/85"
                                      >
                                        <GoogleMapsPinIcon />

                                        {t(
                                          "directions.action",
                                        )}

                                        <ExternalLink
                                          aria-hidden="true"
                                          className="h-3.5 w-3.5"
                                        />
                                      </a>
                                    )}
                                </div>
                              </div>
                            )}

                          <p className="mb-4 flex items-center gap-2 text-xs text-white/70 md:hidden">
                            <Clock3 className="h-4 w-4" />

                            {t(
                              "swipeHint",
                            )}
                          </p>

                          <div className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-3 md:grid md:grid-cols-2 md:overflow-visible md:pb-0 xl:grid-cols-3">
                            {group.map(
                              (
                                item,
                                ticketIndex,
                              ) => {
                                const {
                                  ticket,
                                } = item

                                const showQr =
                                  selectedView ===
                                  "active" &&
                                  ticket.status ===
                                  "active"

                                // One QR on screen at a time, so the door
                                // never scans the ticket next to it: the
                                // first is open, the rest open on a tap and
                                // close the others (details name group).
                                const firstQrIndex =
                                  group.findIndex(
                                    (other) =>
                                      selectedView ===
                                        "active" &&
                                      other.ticket.status ===
                                        "active",
                                  )

                                return (
                                  <article
                                    key={
                                      ticket._id.toString()
                                    }
                                    className="min-w-[88%] snap-center overflow-hidden rounded-md border border-white/10 bg-background sm:min-w-[70%] md:min-w-0"
                                  >
                                    <div className="p-5">
                                      <div className="flex items-start justify-between gap-3">
                                        <div>
                                          <p className="text-xs font-bold uppercase tracking-[0.12em] text-lime">
                                            {
                                              item.tierName
                                            }
                                          </p>

                                          <p className="mt-2 text-sm font-semibold text-white/80">
                                            {t(
                                              "ticketNumber",
                                              {
                                                number:
                                                  ticketIndex +
                                                  1,
                                              },
                                            )}
                                          </p>
                                        </div>

                                        <StatusBadge
                                          status={
                                            ticket.status
                                          }
                                          label={t(
                                            `statuses.${ticket.status}`,
                                          )}
                                        />
                                      </div>

                                      {showQr && (
                                        <details
                                          name={`ticket-qr-${groupIndex}`}
                                          open={
                                            ticketIndex ===
                                            firstQrIndex
                                          }
                                          className="group/qr mt-5"
                                        >
                                          <summary className="flex cursor-pointer list-none items-center justify-center gap-2 rounded-md border border-lime/40 px-4 py-3 text-sm font-bold text-lime group-open/qr:hidden [&::-webkit-details-marker]:hidden">
                                            <QrCode className="h-4 w-4" />
                                            {t(
                                              "showQr",
                                            )}
                                          </summary>

                                        <div className="rounded-md bg-white p-3">
                                          <Image
                                            unoptimized
                                            width={240}
                                            height={240}
                                            src={`/api/tickets/${ticket.publicId}/qr`}
                                            alt={t(
                                              "qrAlt",
                                              {
                                                event:
                                                  item.eventTitle,
                                              },
                                            )}
                                            className="mx-auto aspect-square w-full max-w-60"
                                          />

                                          <p className="mt-3 flex items-center justify-center gap-2 break-all text-center text-xs font-semibold text-black/60">
                                            <QrCode className="h-4 w-4 shrink-0" />

                                            {
                                              ticket.publicId
                                            }
                                          </p>
                                        </div>
                                        </details>
                                      )}

                                      {!showQr && (
                                        <div className="mt-5 flex min-h-36 flex-col items-center justify-center rounded-md border border-dashed border-white/10 px-5 text-center">
                                          <TicketIcon className="h-7 w-7 text-white/60" />

                                          <p className="mt-3 text-sm font-semibold text-white/82">
                                            {t(
                                              `statusMessages.${ticket.status}`,
                                            )}
                                          </p>
                                        </div>
                                      )}

                                      <div className="mt-5 border-t border-white/10 pt-4">
                                        {selectedView ===
                                          "active" &&
                                          (
                                            (PRIMARY_TICKETING_ENABLED && RESALE_ENABLED) ||
                                            ticket.status ===
                                            "listed_for_resale"
                                          ) &&
                                          item.order &&
                                          item.acquisitionPrice !==
                                          null &&
                                          item.acquisitionPrice >
                                          0 &&
                                          (
                                            ticket.status ===
                                            "active" ||
                                            ticket.status ===
                                            "listed_for_resale"
                                          ) && (
                                            <TicketResaleControls
                                              ticketId={
                                                ticket._id.toString()
                                              }
                                              listingId={
                                                item.resaleListing
                                                  ?._id.toString() ??
                                                null
                                              }
                                              listingStatus={
                                                item.resaleListing
                                                  ?.status ===
                                                  "active" ||
                                                  item.resaleListing
                                                    ?.status ===
                                                  "reserved"
                                                  ? item.resaleListing
                                                    .status
                                                  : null
                                              }
                                              currency={
                                                item.order.currency
                                              }
                                              acquisitionPrice={
                                                item.acquisitionPrice
                                              }
                                              listing={
                                                item.resaleListing
                                                  ? {
                                                    currentPrice:
                                                      item.resaleListing
                                                        .currentPrice,
                                                    minimumPrice:
                                                      item.resaleListing
                                                        .minimumPrice,
                                                    pricing:
                                                      resalePricing.get(
                                                        item.resaleListing
                                                          ._id
                                                          .toString(),
                                                      ) ?? null,
                                                  }
                                                  : null
                                              }
                                              eventStartsAt={
                                                item.event
                                                  ?.startsAt
                                                  ?.toISOString() ??
                                                null
                                              }
                                              timezone={
                                                item.event
                                                  ?.timezone ??
                                                "America/Mexico_City"
                                              }
                                              status={
                                                ticket.status
                                              }
                                            />
                                          )}

                                        <Link
                                          href={`/orders/${ticket.orderId.toString()}`}
                                          className="tt-secondary w-full"
                                        >
                                          {t(
                                            "manageOrder",
                                          )}
                                        </Link>
                                      </div>
                                    </div>
                                  </article>
                                )
                              },
                            )}
                          </div>
                        </div>
                      </details>
                      </div>
                    )
                  },
                )}
              </Handoff>
            )}
          </>
        )}
      </div>
    </main>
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
  if (
    !Number.isFinite(
      latitude,
    ) ||
    !Number.isFinite(
      longitude,
    )
  ) {
    return null
  }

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
  if (
    !Number.isFinite(
      latitude,
    ) ||
    !Number.isFinite(
      longitude,
    )
  ) {
    return null
  }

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

function GoogleMapsPinIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 48"
      className="h-6 w-6"
      fill="none"
    >
      <path
        fill="#4285F4"
        d="M24 4C16.27 4 10 10.27 10 18c0 10.5 14 26 14 26s14-15.5 14-26C38 10.27 31.73 4 24 4Z"
      />

      <path
        fill="#34A853"
        d="M24 4c-5.63 0-10.48 3.32-12.71 8.1L24 25.5V4Z"
      />

      <path
        fill="#FBBC04"
        d="M11.29 12.1A13.93 13.93 0 0 0 10 18c0 4.04 2.07 9.13 4.62 13.7L24 25.5 11.29 12.1Z"
      />

      <path
        fill="#EA4335"
        d="M24 4v21.5l9.38 6.2C35.93 27.13 38 22.04 38 18 38 10.27 31.73 4 24 4Z"
      />

      <circle
        cx="24"
        cy="18"
        r="6"
        fill="white"
      />

      <circle
        cx="24"
        cy="18"
        r="3.25"
        fill="#4285F4"
      />
    </svg>
  )
}

function StatusBadge({
  status,
  label,
}: {
  status: string
  label: string
}) {
  const styles =
    status === "active"
      ? "bg-lime/10 text-lime"
      : status ===
        "refund_requested" ||
        status ===
        "refund_pending"
        ? "bg-amber-400/10 text-amber-300"
        : status ===
          "refunded"
          ? "bg-sky-400/10 text-sky-300"
          : status ===
            "used"
            ? "bg-purple-400/10 text-purple-300"
            : status ===
              "disputed"
              ? "bg-red-400/10 text-red-300"
              : "bg-white/5 text-white/78"

  return (
    <span
      className={`shrink-0 rounded-md px-3 py-1 text-xs font-bold uppercase ${styles}`}
    >
      {label}
    </span>
  )
}