import {
  resolveTicketsRemainingDisplay,
} from "@/lib/events/ticketsRemaining"
import {
  salesStillOpenFilter,
} from "@/lib/events/salesWindow"
import {
  absoluteEventCoverUrl,
} from "@/lib/events/defaultCover"
import {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import Event, {
  type EventCategory as DatabaseEventCategory,
} from "@/models/Event"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import TicketTier from "@/models/TicketTier"
import type {
  TicketTockEvent,
} from "@/types/event"
import { toMajorUnits } from "../pricing/currencyUnits"

interface GetPublicHomeEventsParams {
  locale: string
  limit?: number
}

const CATEGORY_MAP: Record<
  DatabaseEventCategory,
  TicketTockEvent["category"]
> = {
  sports: "Sports",
  concerts: "Concerts",
  nightlife: "Nightlife",
  theater: "Theater",
  festivals: "Festivals",
  comedy: "Comedy",
  family: "Family",
  other: "Other",
}

function formatCountdown(
  target:
    | Date
    | null
    | undefined,
) {
  if (!target) {
    return "--:--:--"
  }

  const remainingSeconds =
    Math.max(
      0,
      Math.floor(
        (
          target.getTime() -
          Date.now()
        ) / 1000,
      ),
    )

  const hours =
    Math.floor(
      remainingSeconds /
      3600,
    )

  const minutes =
    Math.floor(
      (
        remainingSeconds %
        3600
      ) / 60,
    )

  const seconds =
    remainingSeconds %
    60

  return [
    hours,
    minutes,
    seconds,
  ]
    .map((value) =>
      value
        .toString()
        .padStart(
          2,
          "0",
        ),
    )
    .join(":")
}

export async function getPublicHomeEvents({
  locale,
  limit = 12,
}: GetPublicHomeEventsParams): Promise<
  TicketTockEvent[]
> {
  await dbConnect()

  const now =
    new Date()

  const events =
    await Event.find({
      status:
        "published",

      visibility:
        "public",

      // Upcoming, or started with sales still open (Cantina item 2).
      ...salesStillOpenFilter(
        now,
      ),
    })
      .select(
        [
          "slug",
          "content",
          "category",
          "featured",
          "coverImage",
          "startsAt",
          "timezone",
          "location",
          "salesStartAt",
          "salesEndAt",
          "ticketsRemainingDisplay",
        ].join(" "),
      )
      .sort({
        featured: -1,
        startsAt: 1,
      })
      .limit(limit)
      .lean()

  if (
    events.length === 0
  ) {
    return []
  }

  const eventIds =
    events.map(
      (event) =>
        event._id,
    )

  const tiers =
    await TicketTier.find({
      eventId: {
        $in:
          eventIds,
      },
      status:
        "active",
    })
      .select(
        [
          "eventId",
          "content",
          "currency",
          "originalPrice",
          "currentPrice",
          "totalQuantity",
          "soldQuantity",
          "reservedQuantity",
          "salesStartAt",
          "salesEndAt",
        ].join(" "),
      )
      .sort({
        currentPrice: 1,
        displayOrder: 1,
      })
      .lean()

  const tierIds =
    tiers.map(
      (tier) =>
        tier._id,
    )

  const schedules =
    tierIds.length > 0
      ? await PriceDropSchedule.find({
        ticketTierId: {
          $in:
            tierIds,
        },
        status: {
          $in: [
            "active",
            "completed",
          ],
        },
      })

        .select(
          "ticketTierId status startAt lastDropAt nextDropAt",
        )

        .lean()
      : []

  const scheduleMap =
    new Map(
      schedules.map(
        (schedule) => [
          schedule.ticketTierId.toString(),
          schedule,
        ],
      ),
    )

  const tiersByEvent =
    new Map<
      string,
      typeof tiers
    >()

  for (
    const tier of tiers
  ) {
    const eventId =
      tier.eventId.toString()

    const current =
      tiersByEvent.get(
        eventId,
      ) ?? []

    current.push(tier)

    tiersByEvent.set(
      eventId,
      current,
    )
  }

  return events.flatMap(
    (event) => {
      const eventTiers =
        tiersByEvent.get(
          event._id.toString(),
        ) ?? []

      if (
        eventTiers.length ===
        0
      ) {
        return []
      }

      const availableQuantity =
        eventTiers.reduce(
          (
            total,
            tier,
          ) =>
            total +
            Math.max(
              0,
              tier.totalQuantity -
              tier.soldQuantity -
              tier.reservedQuantity,
            ),
          0,
        )

      const content =
        locale === "pt-BR"
          ? event.content?.pt ??
          event.content?.es ??
          event.content?.en
          : locale === "en"
            ? event.content?.en ??
            event.content?.es ??
            event.content?.pt
            : event.content?.es ??
            event.content?.en ??
            event.content?.pt

      if (!content) {
        return []
      }

      const cards =
        eventTiers.map(
        (tier) => {
          const tierContent =
            locale === "pt-BR"
              ? tier.content?.pt ??
              tier.content?.es ??
              tier.content?.en
              : locale === "en"
                ? tier.content?.en ??
                tier.content?.es ??
                tier.content?.pt
                : tier.content?.es ??
                tier.content?.en ??
                tier.content?.pt

          const originalPrice =
            tier.originalPrice

          const currentPrice =
            tier.currentPrice

          const discountPercentage =
            originalPrice > 0
              ? Math.max(
                0,
                Math.round(
                  (
                    (
                      originalPrice -
                      currentPrice
                    ) /
                    originalPrice
                  ) * 100,
                ),
              )
              : 0

          const availableQuantity =
            Math.max(
              0,
              tier.totalQuantity -
              tier.soldQuantity -
              tier.reservedQuantity,
            )

          const salesStartAt =
            tier.salesStartAt ??
            event.salesStartAt

          const salesEndAt =
            tier.salesEndAt ??
            event.salesEndAt

          const salesStatus:
            TicketTockEvent["salesStatus"] =
            salesStartAt &&
              salesStartAt > now
              ? "coming_soon"
              : salesEndAt &&
                salesEndAt <= now
                ? "sales_ended"
                : "on_sale"

          const salesStartLabel =
            salesStartAt
              ? new Intl.DateTimeFormat(
                locale,
                {
                  dateStyle:
                    "medium",

                  timeStyle:
                    "short",

                  timeZone:
                    event.timezone,
                },
              ).format(
                salesStartAt,
              )
              : null

          const schedule =
            scheduleMap.get(
              tier._id.toString(),
            )


          const lastPriceChangeAt =
            schedule?.lastDropAt ??
            schedule?.startAt ??
            null


          const pricingStatus:
            TicketTockEvent["pricingStatus"] =
            schedule?.status ===
              "active"
              ? "scheduled"
              : schedule?.status ===
                "completed"
                ? "final_price"
                : "fixed"

          return {
            id:
              tier._id.toString(),

            ticketTierId:
              tier._id.toString(),

            ticketName:
              tierContent?.name ??
              "Ticket",

            slug:
              event.slug,

            title:
              content.title,

            category:
              CATEGORY_MAP[
              event.category
              ],

            image:
              absoluteEventCoverUrl(
                event,
              ),

            venue:
              event.location
                .venueName,

            pricingStatus,

            location: [
              event.location.city,
              event.location.country,
            ]
              .filter(Boolean)
              .join(", "),

            latitude:
              event.location.geo
                ?.coordinates?.[1] ??
              null,

            longitude:
              event.location.geo
                ?.coordinates?.[0] ??
              null,

            // In the venue's own time zone, like the event page (the
            // server runs in UTC, so a 9 PM show would read 12 AM).
            dateLabel:
              new Intl.DateTimeFormat(
                locale,
                {
                  dateStyle:
                    "medium",

                  timeStyle:
                    "short",

                  timeZone:
                    event.timezone,
                },
              ).format(
                event.startsAt,
              ),

            startsAt:
              event.startsAt.toISOString(),

            originalPrice:
              toMajorUnits(
                originalPrice,
                tier.currency,
              ),

            currentPrice:
              toMajorUnits(
                currentPrice,
                tier.currency,
              ),

            currency:
              tier.currency as
              TicketTockEvent["currency"],

            discountPercentage,


            // Zero when the promoter hides counts (Cantina item 5), so
            // cards show no "tickets remaining" line.
            ...(resolveTicketsRemainingDisplay(
              event,
            ) === "shown"
              ? {
                discountedTicketsRemaining:
                  availableQuantity,

                totalTicketsQuantity:
                  tier.totalQuantity,
              }
              : {
                discountedTicketsRemaining: 0,

                totalTicketsQuantity: 0,
              }),

            lastPriceChangeAt:
              lastPriceChangeAt
                ?.toISOString() ??
              null,

            nextPriceDropAt:
              schedule?.nextDropAt
                ?.toISOString() ??
              null,

            featured:
              event.featured,

            salesStatus,
            salesStartAt:
              salesStartAt
                ?.toISOString() ??
              null,
          }
        },
      )

      // One card per event, not one per ticket type (the same event showed
      // twice on the home page). The headline is the cheapest ticket type on
      // sale; the event page lists every ticket type.
      if (cards.length <= 1) {
        return cards
      }

      const onSaleCards =
        cards.filter(
          (card) =>
            card.salesStatus ===
            "on_sale",
        )

      const headline =
        [...(
          onSaleCards.length > 0
            ? onSaleCards
            : cards
        )].sort(
          (first, second) =>
            first.currentPrice -
            second.currentPrice,
        )[0]

      const countsShown =
        headline.totalTicketsQuantity > 0

      return [
        {
          ...headline,

          ticketName:
            ticketTypesLabel(
              cards.length,
              locale,
            ),

          // Every ticket type, cheapest first, so the buyer sees the options
          // on the card itself.
          ticketOptions:
            [...cards]
              .sort(
                (first, second) =>
                  first.currentPrice -
                  second.currentPrice,
              )
              .map((card) => ({
                id: card.ticketTierId,
                name: card.ticketName,
                currentPrice:
                  card.currentPrice,
                originalPrice:
                  card.originalPrice,
                salesStatus:
                  card.salesStatus,
              })),

          // The whole event's tickets, not just the headline type's.
          ...(countsShown
            ? {
              discountedTicketsRemaining:
                availableQuantity,

              totalTicketsQuantity:
                eventTiers.reduce(
                  (total, tier) =>
                    total +
                    tier.totalQuantity,
                  0,
                ),
            }
            : {}),
        },
      ]
    },
  )
}

// "3 ticket types", shown on a home card where an event has several.
function ticketTypesLabel(
  count: number,
  locale: string,
) {
  if (locale === "pt-BR") {
    return `${count} tipos de ingresso`
  }

  if (locale === "en") {
    return `${count} ticket types`
  }

  return `${count} tipos de entrada`
}