import {
  NextResponse,
} from "next/server"

import { absoluteEventCoverUrl } from "@/lib/events/defaultCover"
import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  toMajorUnits,
} from "@/lib/pricing/currencyUnits"

import Event from "@/models/Event"
import { RESALE_ENABLED } from "@/lib/features"

import Order from "@/models/Order"

import {
  getResalePricingSummaries,
} from "@/lib/pricing/resalePriceDrops"
import ResaleListing from "@/models/ResaleListing"

import Ticket from "@/models/Ticket"

import TicketTier from "@/models/TicketTier"

export const runtime =
  "nodejs"

type TicketView =
  | "active"
  | "refunds"
  | "past"

type SupportedLocale =
  | "en"
  | "es-MX"
  | "pt-BR"

function parseLocale(
  value:
    string | null,
):
  SupportedLocale {
  if (
    value === "en" ||
    value === "pt-BR"
  ) {
    return value
  }

  return "es-MX"
}

function resolveContent<
  T extends {
    es?: unknown
    en?: unknown
    pt?: unknown
  },
>(
  content:
    | T
    | null
    | undefined,

  locale:
    SupportedLocale,
) {
  if (!content) {
    return undefined
  }

  if (
    locale ===
    "pt-BR"
  ) {
    return (
      content.pt ??
      content.es ??
      content.en
    )
  }

  if (
    locale ===
    "en"
  ) {
    return (
      content.en ??
      content.es ??
      content.pt
    )
  }

  return (
    content.es ??
    content.en ??
    content.pt
  )
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function GET(
  request: Request,
) {
  const user =
    await requireMobileUser(
      request,
    )

  if (!user) {
    return NextResponse.json(
      {
        ok: false,

        error:
          "authentication_required",
      },
      {
        status: 401,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  try {
    const url =
      new URL(
        request.url,
      )

    const locale =
      parseLocale(
        url.searchParams.get(
          "locale",
        ),
      )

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

    if (
      tickets.length ===
      0
    ) {
      return NextResponse.json(
        {
          ok: true,

          data: {
            tickets: [],

            counts: {
              active: 0,

              refunds: 0,

              past: 0,
            },
          },
        },
        {
          headers: {
            ...mobileCorsHeaders,

            "Cache-Control":
              "private, no-store",
          },
        },
      )
    }

    const eventIds =
      [
        ...new Set(
          tickets.map(
            ticket =>
              ticket.eventId.toString(),
          ),
        ),
      ]

    const tierIds =
      [
        ...new Set(
          tickets.map(
            ticket =>
              ticket.ticketTierId.toString(),
          ),
        ),
      ]

    const orderIds =
      [
        ...new Set(
          tickets.map(
            ticket =>
              ticket.orderId.toString(),
          ),
        ),
      ]

    const [
      events,
      tiers,
      orders,
      resaleListings,
    ] =
      await Promise.all([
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
                ticket =>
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
          event => [
            event._id.toString(),

            event,
          ],
        ),
      )

    const tierMap =
      new Map(
        tiers.map(
          tier => [
            tier._id.toString(),

            tier,
          ],
        ),
      )

    const orderMap =
      new Map(
        orders.map(
          order => [
            order._id.toString(),

            order,
          ],
        ),
      )

    const resaleListingMap =
      new Map(
        resaleListings.map(
          listing => [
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

    const serializedTickets =
      tickets.map(
        ticket => {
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

          const resaleControlsVisible =
            RESALE_ENABLED ||
            ticket.status ===
              "listed_for_resale"

          const acquisitionPriceMinor =
            typeof ticket
              .acquisitionPrice ===
              "number" &&
            Number.isSafeInteger(
              ticket.acquisitionPrice,
            ) &&
            ticket.acquisitionPrice >=
              0
              ? ticket.acquisitionPrice
              : typeof orderItem
                    ?.unitPrice ===
                  "number" &&
                  Number.isSafeInteger(
                    orderItem.unitPrice,
                  )
                ? orderItem.unitPrice
                : null

          const eventContent =
            resolveContent(
              event?.content,
              locale,
            ) as
              | {
                  title:
                    string
                }
              | undefined

          const tierContent =
            resolveContent(
              tier?.content,
              locale,
            ) as
              | {
                  name:
                    string
                }
              | undefined

          const eventHasPassed =
            event
              ? (
                  event.endsAt ??
                  event.startsAt
                ) <= now
              : true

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

          const resaleListing =
            resaleListingMap.get(
              ticket._id.toString(),
            )

          const currency =
            (
              order?.currency ??
              "MXN"
            ) as
              | "CLP"
              | "USD"
              | "EUR"
              | "GBP"

          const coordinates =
            event?.location
              .geo
              ?.coordinates

          return {
            id:
              ticket._id.toString(),

            publicId:
              ticket.publicId,

            orderId:
              ticket.orderId.toString(),

            eventId:
              ticket.eventId.toString(),

            ticketTierId:
              ticket.ticketTierId.toString(),

            ticketNumber:
              ticket.ticketNumber,

            status:
              ticket.status,

            view,

            qrAvailable:
              view ===
                "active" &&
              ticket.status ===
                "active",

            issuedAt:
              ticket.issuedAt.toISOString(),

            checkedInAt:
              ticket.checkedInAt
                ?.toISOString() ??
              null,

            holderName:
              ticket.holderName,

            holderEmail:
              ticket.holderEmail,

            // The app shows its "resell" controls only when this is set,
            // so it is withheld while the Market is off (except for a
            // ticket already listed, so its seller can cancel).
            acquisitionPriceMinor:
              resaleControlsVisible
                ? acquisitionPriceMinor
                : null,

            acquisitionPrice:
              acquisitionPriceMinor !==
              null
                ? toMajorUnits(
                    acquisitionPriceMinor,

                    currency,
                  )
                : null,

            currency,

            event: event
              ? {
                  slug:
                    event.slug,

                  title:
                    eventContent
                      ?.title ??
                    "Unknown event",

                  // The promoter's image, or the branded default cover.
                  coverImage:
                    absoluteEventCoverUrl(event),

                  startsAt:
                    event.startsAt.toISOString(),

                  endsAt:
                    event.endsAt
                      ?.toISOString() ??
                    null,

                  timezone:
                    event.timezone,

                  location: {
                    venueName:
                      event.location
                        .venueName,

                    address:
                      [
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
                        .filter(
                          Boolean,
                        )
                        .join(", "),

                    latitude:
                      coordinates?.[1] ??
                      null,

                    longitude:
                      coordinates?.[0] ??
                      null,
                  },
                }
              : null,

            tierName:
              tierContent
                ?.name ??
              "Unknown tier",

            resaleListing:
              resaleListing
                ? {
                    id:
                      resaleListing
                        ._id
                        .toString(),

                    status:
                      resaleListing
                        .status,

                    currentPriceMinor:
                      resaleListing
                        .currentPrice,

                    minimumPriceMinor:
                      resaleListing
                        .minimumPrice,

                    // Promoters' strategy the seller chose, next drop.
                    pricing:
                      resalePricing.get(
                        resaleListing
                          ._id
                          .toString(),
                      ) ?? null,
                  }
                : null,
          }
        },
      )

    const counts =
      serializedTickets.reduce(
        (
          result,
          ticket,
        ) => {
          result[
            ticket.view
          ] += 1

          return result
        },
        {
          active: 0,

          refunds: 0,

          past: 0,
        },
      )

    return NextResponse.json(
      {
        ok: true,

        data: {
          tickets:
            serializedTickets,

          counts,
        },
      },
      {
        headers: {
          ...mobileCorsHeaders,

          "Cache-Control":
            "private, no-store",
        },
      },
    )
  } catch (error) {
    console.error(
      "Mobile ticket wallet failed:",
      error,
    )

    return NextResponse.json(
      {
        ok: false,

        error:
          "tickets_unavailable",
      },
      {
        status: 500,

        headers: {
          ...mobileCorsHeaders,

          "Cache-Control":
            "private, no-store",
        },
      },
    )
  }
}