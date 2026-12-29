// lib/dashboard/loadPromoterHome.ts

import { absoluteEventCoverUrl } from "@/lib/events/defaultCover"
import "server-only"

import {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import Event from "@/models/Event"
import Order from "@/models/Order"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import TicketModel from "@/models/Ticket"
import TicketTier from "@/models/TicketTier"

interface GrossSalesResult {
  _id: string
  amount: number
}

interface TicketCapacityResult {
  totalQuantity: number
}

export interface PromoterEventSummary {
  id: string
  slug: string
  title: string
  status: string

  image:
  | string
  | null

  startsAt: string
  timezone: string

  venueName: string
  city: string

  soldQuantity: number
  totalQuantity: number

  grossSales:
  | {
    currency: string
    amount: number
  }
  | null

  priceDropActive: boolean
  // The event is over (its end, or start when it has no end, has passed).
  ended: boolean

  // Only drafts and events sent back for changes, with no ticket sold or
  // reserved, can be deleted (the delete route's rule). Worked out before
  // ticket numbers are hidden from team members.
  deletable: boolean
}

export type PromoterHome =
  Awaited<ReturnType<typeof loadPromoterHome>>

/**
 * Everything the "my events" part of a dashboard needs, for any user who
 * creates events (promoters, and admins who create their own).
 */
export async function loadPromoterHome(
  userId: string,
  locale: string,
) {
  const user = {
    id: userId,
  }

  await dbConnect()

  const [
    eventDocuments,
    publishedEvents,
    ticketsSold,
    grossSalesDocuments,
    ticketCapacityDocuments,
  ] = await Promise.all([
    Event.find({
      promoterId:
        user.id,
    })
      .select(
        [
          "slug",
          "content",
          "status",
          "coverImage",
          "startsAt",
          "endsAt",
          "ticketStages",
          "timezone",
          "location",
        ].join(" "),
      )
      .sort({
        createdAt: -1,
      })
      .lean(),

    Event.countDocuments({
      promoterId:
        user.id,

      status:
        "published",
    }),

    TicketModel.countDocuments({
      promoterId:
        user.id,

      status: {
        $in: [
          "active",
          "used",
          "refund_pending",
          "refunded",
          "disputed",
        ],
      },
    }),

    Order.aggregate<GrossSalesResult>([
      {
        $match: {
          promoterId:
            new Types.ObjectId(
              user.id,
            ),
          status: {
            $in: [
              "paid",
              "partially_refunded",
              "refunded",
              "disputed",
            ],
          },
        },
      },
      {
        $group: {
          _id:
            "$currency",
          amount: {
            $sum:
              "$subtotal",
          },
        },
      },
      {
        $sort: {
          _id:
            1,
        },
      },
    ]),

    TicketTier.aggregate<TicketCapacityResult>([
      {
        $match: {
          promoterId:
            new Types.ObjectId(
              user.id,
            ),
        },
      },
      {
        $group: {
          _id:
            null,
          totalQuantity: {
            $sum:
              "$totalQuantity",
          },
        },
      },
    ]),
  ])

  const promoterObjectId =
    new Types.ObjectId(user.id)

  const currentTime =
    new Date()

  const eventObjectIds =
    eventDocuments.map(
      (event) => event._id,
    )

  const [
    tierTotalsByEvent,
    grossByEvent,
    activePriceDrops,
  ] = await Promise.all([
    TicketTier.aggregate<{
      _id: Types.ObjectId
      totalQuantity: number
      soldQuantity: number
      reservedQuantity: number
    }>([
      {
        $match: {
          promoterId:
            promoterObjectId,
        },
      },
      {
        $group: {
          _id: "$eventId",
          totalQuantity: {
            $sum: "$totalQuantity",
          },
          soldQuantity: {
            $sum: "$soldQuantity",
          },
          reservedQuantity: {
            $sum: "$reservedQuantity",
          },
        },
      },
    ]),

    Order.aggregate<{
      _id: {
        eventId: Types.ObjectId
        currency: string
      }
      amount: number
    }>([
      {
        $match: {
          promoterId:
            promoterObjectId,
          status: {
            $in: [
              "paid",
              "partially_refunded",
              "disputed",
            ],
          },
        },
      },
      {
        $group: {
          _id: {
            eventId: "$eventId",
            currency: "$currency",
          },
          amount: {
            $sum: "$subtotal",
          },
        },
      },
    ]),

    PriceDropSchedule.find({
      eventId: {
        $in: eventObjectIds,
      },
      status: "active",
    })
      .select("eventId nextDropAt")
      .lean(),
  ])

  const tierTotals =
    new Map(
      tierTotalsByEvent.map(
        (row) => [
          row._id.toString(),
          row,
        ],
      ),
    )

  const grossTotals =
    new Map<
      string,
      {
        currency: string
        amount: number
      }
    >()

  for (const row of grossByEvent) {
    const key =
      row._id.eventId.toString()

    // One currency per event is the norm; keep the largest if mixed.
    const current =
      grossTotals.get(key)

    if (
      !current ||
      row.amount > current.amount
    ) {
      grossTotals.set(key, {
        currency: row._id.currency,
        amount: row.amount,
      })
    }
  }

  // Events that are over, and rising-stages events, don't drop prices: a
  // leftover "active" schedule on them isn't a running price drop.
  const endedEventIds =
    new Set(
      eventDocuments
        .filter(
          (event) =>
            (event.endsAt ?? event.startsAt) <=
            currentTime,
        )
        .map(
          (event) =>
            event._id.toString(),
        ),
    )

  const stageEventIds =
    new Set(
      eventDocuments
        .filter(
          (event) =>
            event.ticketStages === true,
        )
        .map(
          (event) =>
            event._id.toString(),
        ),
    )

  const liveDropSchedules =
    activePriceDrops.filter(
      (schedule) =>
        !endedEventIds.has(
          schedule.eventId.toString(),
        ) &&
        !stageEventIds.has(
          schedule.eventId.toString(),
        ),
    )

  const eventsWithPriceDrops =
    new Set(
      liveDropSchedules.map(
        (schedule) =>
          schedule.eventId.toString(),
      ),
    )

  const nextPriceDropAt =
    liveDropSchedules
      .map(
        (schedule) =>
          schedule.nextDropAt,
      )
      .filter(
        (value): value is Date =>
          value instanceof Date &&
          value > currentTime,
      )
      .sort(
        (first, second) =>
          first.getTime() -
          second.getTime(),
      )[0] ?? null

  const grossSales =
    grossSalesDocuments.map(
      (summary) => ({
        currency:
          summary._id,
        amount:
          summary.amount,
      }),
    )

  const totalTicketCapacity =
    ticketCapacityDocuments[0]
      ?.totalQuantity ??
    0

  const conversionRate =
    totalTicketCapacity > 0
      ? Math.min(
        1,
        ticketsSold /
        totalTicketCapacity,
      )
      : 0

  const events:
    PromoterEventSummary[] =
    eventDocuments.map(
      (event) => {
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

        return {
          id:
            event._id.toString(),

          slug:
            event.slug,

          title:
            content?.title ??
            "Untitled event",

          status:
            event.status,

          image:
            // Full address: the app shows this too (/api/mobile/dashboard).
            absoluteEventCoverUrl(event),

          startsAt:
            event.startsAt.toISOString(),

          timezone:
            event.timezone,

          venueName:
            event.location
              .venueName,

          city:
            event.location.city,

          soldQuantity:
            tierTotals.get(
              event._id.toString(),
            )?.soldQuantity ?? 0,

          totalQuantity:
            tierTotals.get(
              event._id.toString(),
            )?.totalQuantity ?? 0,

          grossSales:
            grossTotals.get(
              event._id.toString(),
            ) ?? null,

          priceDropActive:
            eventsWithPriceDrops.has(
              event._id.toString(),
            ),

          ended:
            endedEventIds.has(
              event._id.toString(),
            ),

          deletable:
            (
              event.status === "draft" ||
              event.status === "rejected"
            ) &&
            (tierTotals.get(
              event._id.toString(),
            )?.soldQuantity ?? 0) === 0 &&
            (tierTotals.get(
              event._id.toString(),
            )?.reservedQuantity ?? 0) === 0,
        }
      },
    )
      // Past events stay listed (sales and payouts), below the rest.
      .sort(
        (first, second) =>
          Number(first.ended) -
          Number(second.ended),
      )

  const upcomingPublished =
    eventDocuments
      .filter(
        (event) =>
          event.status ===
            "published" &&
          event.startsAt >
            currentTime,
      )
      .sort(
        (first, second) =>
          first.startsAt.getTime() -
          second.startsAt.getTime(),
      )


  return {
    events,
    nextUpId:
      upcomingPublished[0]
        ?._id.toString() ??
      null,
    upcomingCount:
      upcomingPublished.length,
    stats: {
      publishedEvents,
      ticketsSold,
      grossSales,
      conversionRate,
      priceDropsRunning:
        eventsWithPriceDrops.size,
      nextPriceDropAt:
        nextPriceDropAt?.toISOString() ??
        null,
    },
  }
}

