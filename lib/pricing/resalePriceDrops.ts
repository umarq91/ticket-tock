// lib/pricing/resalePriceDrops.ts
//
// Price-drop schedules for TockTrade listings: the same PriceDropSchedule
// records and worker as promoters' ticket types, scoped to one listing.
// - newResalePriceDropSchedule: the record to save beside a new listing
// - stopResalePriceDrop: "Stop price drops" (keeps the price reached)
// - getResalePricingSummaries: strategy and next drop, for sellers' screens
//   and the "Price dropping" badge

import {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  calculateNextPrice,
} from "@/lib/pricing/calculateNextPrice"
import type {
  ResaleListingKind,
  ResalePriceDropPlan,
} from "@/lib/pricing/planResalePriceDrop"
import ExternalResaleListing from "@/models/ExternalResaleListing"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import ResaleListing from "@/models/ResaleListing"
import type {
  PriceDropStrategy,
} from "@/types/price-drop"

export function resaleScheduleScope(
  kind: ResaleListingKind,
) {
  return kind === "tickettock"
    ? ("resale_listing" as const)
    : ("external_resale_listing" as const)
}

export function newResalePriceDropSchedule({
  kind,
  plan,
  listingId,
  sellerId,
}: {
  kind: ResaleListingKind
  plan: Extract<
    ResalePriceDropPlan,
    { ok: true }
  >
  listingId: Types.ObjectId
  sellerId: Types.ObjectId | string
}) {
  const generated =
    plan.schedule

  if (!generated) {
    return null
  }

  return new PriceDropSchedule({
    scope:
      resaleScheduleScope(kind),
    resaleListingId:
      kind === "tickettock"
        ? listingId
        : null,
    externalResaleListingId:
      kind === "other_app"
        ? listingId
        : null,
    sellerId:
      new Types.ObjectId(
        String(sellerId),
      ),
    status:
      generated.nextDropAt
        ? "active"
        : "completed",
    strategy:
      generated.strategy,
    trigger:
      generated.trigger,
    dropType:
      generated.dropType,
    dropValue:
      generated.dropValue,
    intervalMinutes:
      generated.intervalMinutes,
    startAt:
      generated.startAt,
    endAt:
      generated.endAt,
    nextDropAt:
      generated.nextDropAt ??
      undefined,
    totalDropsApplied: 0,
    maximumDrops:
      generated.maximumDrops,
    history: [],
  })
}

export async function stopResalePriceDrop({
  kind,
  listingId,
  sellerId,
}: {
  kind: ResaleListingKind
  listingId: string
  sellerId: string
}) {
  if (
    !Types.ObjectId.isValid(
      listingId,
    ) ||
    !Types.ObjectId.isValid(
      sellerId,
    )
  ) {
    return false
  }

  await dbConnect()

  const listingFilter = {
    _id:
      new Types.ObjectId(
        listingId,
      ),
    sellerId:
      new Types.ObjectId(
        sellerId,
      ),
  }

  const listing =
    kind === "tickettock"
      ? await ResaleListing.findOne(
        listingFilter,
      )
        .select("_id")
        .lean()
      : await ExternalResaleListing.findOne(
        listingFilter,
      )
        .select("_id")
        .lean()

  if (!listing) {
    return false
  }

  await PriceDropSchedule.updateMany(
    {
      scope:
        resaleScheduleScope(kind),
      ...(kind === "tickettock"
        ? {
          resaleListingId:
            listing._id,
        }
        : {
          externalResaleListingId:
            listing._id,
        }),
      status: {
        $in: [
          "draft",
          "scheduled",
          "active",
          "paused",
        ],
      },
    },
    {
      $set: {
        status: "cancelled",
      },
      $unset: {
        nextDropAt: 1,
      },
    },
  )

  return true
}

export interface ResalePricingSummary {
  strategy: PriceDropStrategy
  // active: still dropping; completed: reached the end; cancelled: the
  // seller stopped it.
  status: string
  nextDropAt: string | null
  // What the price becomes at the next drop (minor units).
  nextPrice: number | null
}

// Latest schedule per listing, keyed by listing id.
export async function getResalePricingSummaries({
  kind,
  listings,
}: {
  kind: ResaleListingKind
  listings: Array<{
    _id: Types.ObjectId | string
    currentPrice: number
    minimumPrice: number | null
  }>
}) {
  const summaries =
    new Map<
      string,
      ResalePricingSummary
    >()

  if (listings.length === 0) {
    return summaries
  }

  const ids =
    listings.map(
      (listing) =>
        new Types.ObjectId(
          String(listing._id),
        ),
    )

  const listingField =
    kind === "tickettock"
      ? "resaleListingId"
      : "externalResaleListingId"

  const schedules =
    await PriceDropSchedule.find({
      scope:
        resaleScheduleScope(kind),
      [listingField]: {
        $in: ids,
      },
    })
      .select(
        `${listingField} strategy status nextDropAt dropType dropValue createdAt`,
      )
      .sort({
        createdAt: 1,
      })
      .lean()

  const byId =
    new Map(
      listings.map(
        (listing) => [
          String(listing._id),
          listing,
        ],
      ),
    )

  for (const schedule of schedules) {
    const listingId =
      String(
        kind === "tickettock"
          ? schedule.resaleListingId
          : schedule.externalResaleListingId,
      )

    const listing =
      byId.get(listingId)

    if (!listing) {
      continue
    }

    const active =
      schedule.status ===
        "active" &&
      Boolean(
        schedule.nextDropAt,
      )

    summaries.set(
      listingId,
      {
        strategy:
          schedule.strategy as PriceDropStrategy,
        status:
          schedule.status,
        nextDropAt:
          active
            ? schedule.nextDropAt!.toISOString()
            : null,
        nextPrice:
          active &&
          listing.minimumPrice != null
            ? calculateNextPrice({
              currentPrice:
                listing.currentPrice,
              minimumPrice:
                listing.minimumPrice,
              dropType:
                schedule.dropType,
              dropValue:
                schedule.dropValue,
            })
            : null,
      },
    )
  }

  return summaries
}
