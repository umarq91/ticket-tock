// lib/pricing/applyScheduledPriceDrop.ts
//
// Applies one due drop of a price-drop schedule. A schedule lowers either a
// promoter's ticket type or a TockTrade listing (types/price-drop.ts,
// scope); both use the same strategy maths, interval and history here.

import {
  Types,
  type ClientSession,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  calculateNextDropAt,
} from "@/lib/pricing/calculateNextDropAt"
import {
  calculateNextPrice,
} from "@/lib/pricing/calculateNextPrice"
import {
  grantPriceDropCredits,
} from "@/lib/pricing/priceDropGuarantee"
import ExternalResaleListing from "@/models/ExternalResaleListing"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import ResaleListing from "@/models/ResaleListing"
import TicketTier from "@/models/TicketTier"

type ScheduleDocument =
  NonNullable<
    Awaited<
      ReturnType<
        typeof PriceDropSchedule.findOne
      >
    >
  >

export interface PriceDropResult {
  applied: boolean
  previousPrice: number
  currentPrice: number
  nextDropAt: Date | null
}

// The drop is due but has to wait: a buyer is checking out the listing.
// The worker tries again on its next run, without logging a failure.
export class PriceDropWaitError extends Error {
  constructor(reason: string) {
    super(reason)
    this.name =
      "PriceDropWaitError"
  }
}

// Seller fee and buyer fee follow the price (lib/commerce/resaleRules.ts),
// at the rates stored on the listing.
function resaleFeesAt(
  price: number,
  sellerFeeRateBps: number,
  buyerFeeRateBps: number,
) {
  const sellerFee =
    Math.round(
      price *
        (sellerFeeRateBps /
          10000),
    )

  const buyerFee =
    Math.round(
      price *
        (buyerFeeRateBps /
          10000),
    )

  return {
    sellerFee,
    buyerFee,
    sellerProceeds:
      price - sellerFee,
    buyerTotal:
      price + buyerFee,
  }
}

// Moves the schedule on after a drop: history, next drop, completion.
function advanceSchedule({
  schedule,
  previousPrice,
  nextPrice,
  minimumPrice,
  now,
}: {
  schedule: ScheduleDocument
  previousPrice: number
  nextPrice: number
  minimumPrice: number
  now: Date
}) {
  const reachedMaximumDrops =
    typeof schedule.maximumDrops ===
    "number" &&
    schedule.totalDropsApplied +
    1 >=
    schedule.maximumDrops

  const reachedMinimumPrice =
    nextPrice <=
    minimumPrice

  const effectiveDropAt =
    schedule.nextDropAt ??
    now

  const nextDropAt =
    schedule.intervalMinutes
      ? calculateNextDropAt({
        from:
          effectiveDropAt,
        intervalMinutes:
          schedule.intervalMinutes,
        endAt:
          schedule.endAt,
      })
      : null

  schedule.lastDropAt =
    now
  schedule.nextDropAt =
    nextDropAt ?? undefined
  schedule.totalDropsApplied +=
    1

  schedule.history.push({
    previousPrice,
    newPrice: nextPrice,
    reason: "time",
    appliedAt: now,
  })

  if (
    reachedMinimumPrice ||
    reachedMaximumDrops ||
    !nextDropAt
  ) {
    schedule.status =
      "completed"
    schedule.nextDropAt =
      undefined
  }
}

// A TockTrade listing that is no longer on sale: its schedule stops.
async function cancelForListing(
  schedule: ScheduleDocument,
  currentPrice: number,
  session: ClientSession,
): Promise<PriceDropResult> {
  schedule.status =
    "cancelled"
  schedule.nextDropAt =
    undefined

  await schedule.save({
    session,
  })

  return {
    applied: false,
    previousPrice:
      currentPrice,
    currentPrice,
    nextDropAt: null,
  }
}

async function applyToTicketTockListing(
  schedule: ScheduleDocument,
  now: Date,
  session: ClientSession,
): Promise<PriceDropResult> {
  const listing =
    await ResaleListing.findById(
      schedule.resaleListingId,
    ).session(session)

  if (
    !listing ||
    (listing.status !== "active" &&
      listing.status !== "reserved")
  ) {
    return cancelForListing(
      schedule,
      listing?.currentPrice ?? 0,
      session,
    )
  }

  if (listing.status === "reserved") {
    throw new PriceDropWaitError(
      "resale_listing_reserved",
    )
  }

  const previousPrice =
    listing.currentPrice

  const nextPrice =
    calculateNextPrice({
      currentPrice:
        listing.currentPrice,
      minimumPrice:
        listing.minimumPrice,
      dropType:
        schedule.dropType,
      dropValue:
        schedule.dropValue,
    })

  const fees =
    resaleFeesAt(
      nextPrice,
      listing.resaleCommissionRateBps,
      listing.customerServiceFeeRateBps,
    )

  listing.currentPrice =
    nextPrice
  listing.resaleCommission =
    fees.sellerFee
  listing.customerServiceFee =
    fees.buyerFee
  listing.sellerProceeds =
    fees.sellerProceeds
  listing.buyerTotal =
    fees.buyerTotal

  advanceSchedule({
    schedule,
    previousPrice,
    nextPrice,
    minimumPrice:
      listing.minimumPrice,
    now,
  })

  await Promise.all([
    listing.save({
      session,
    }),
    schedule.save({
      session,
    }),
  ])

  return {
    applied:
      nextPrice !== previousPrice,
    previousPrice,
    currentPrice: nextPrice,
    nextDropAt:
      schedule.nextDropAt ?? null,
  }
}

async function applyToOtherAppListing(
  schedule: ScheduleDocument,
  now: Date,
  session: ClientSession,
): Promise<PriceDropResult> {
  const listing =
    await ExternalResaleListing.findById(
      schedule.externalResaleListingId,
    ).session(session)

  if (
    !listing ||
    listing.minimumPrice == null ||
    (listing.status !== "active" &&
      listing.status !== "reserved")
  ) {
    return cancelForListing(
      schedule,
      listing?.listingPrice ?? 0,
      session,
    )
  }

  if (listing.status === "reserved") {
    throw new PriceDropWaitError(
      "resale_listing_reserved",
    )
  }

  const previousPrice =
    listing.listingPrice

  const nextPrice =
    calculateNextPrice({
      currentPrice:
        listing.listingPrice,
      minimumPrice:
        listing.minimumPrice,
      dropType:
        schedule.dropType,
      dropValue:
        schedule.dropValue,
    })

  const fees =
    resaleFeesAt(
      nextPrice,
      listing.sellerFeeRateBps,
      listing.buyerFeeRateBps,
    )

  listing.listingPrice =
    nextPrice
  listing.sellerFee =
    fees.sellerFee
  listing.buyerFee =
    fees.buyerFee
  listing.sellerProceeds =
    fees.sellerProceeds

  advanceSchedule({
    schedule,
    previousPrice,
    nextPrice,
    minimumPrice:
      listing.minimumPrice,
    now,
  })

  await Promise.all([
    listing.save({
      session,
    }),
    schedule.save({
      session,
    }),
  ])

  return {
    applied:
      nextPrice !== previousPrice,
    previousPrice,
    currentPrice: nextPrice,
    nextDropAt:
      schedule.nextDropAt ?? null,
  }
}

async function applyToTicketTier(
  schedule: ScheduleDocument,
  now: Date,
  session: ClientSession,
): Promise<PriceDropResult> {
  const tier =
    await TicketTier.findOne(
      {
        _id:
          schedule.ticketTierId,
        eventId:
          schedule.eventId,
        status: "active",
      },
    ).session(session)

  if (!tier) {
    throw new Error(
      "Active ticket tier not found.",
    )
  }

  const previousPrice =
    tier.currentPrice

  const nextPrice =
    calculateNextPrice({
      currentPrice:
        tier.currentPrice,
      minimumPrice:
        tier.minimumPrice,
      dropType:
        schedule.dropType,
      dropValue:
        schedule.dropValue,
    })

  tier.currentPrice =
    nextPrice
  tier.version += 1

  advanceSchedule({
    schedule,
    previousPrice,
    nextPrice,
    minimumPrice:
      tier.minimumPrice,
    now,
  })

  await Promise.all([
    tier.save({
      session,
    }),

    schedule.save({
      session,
    }),
  ])

  return {
    applied:
      nextPrice !==
      previousPrice,
    previousPrice,
    currentPrice:
      nextPrice,
    nextDropAt:
      schedule.nextDropAt ??
      null,
  }
}

export async function applyScheduledPriceDrop(
  scheduleId: string,
) {
  await dbConnect()

  if (
    !Types.ObjectId.isValid(
      scheduleId,
    )
  ) {
    throw new Error(
      "Invalid price-drop schedule ID.",
    )
  }

  const databaseSession =
    await PriceDropSchedule.startSession()

  try {
    let result:
      | PriceDropResult
      | undefined

    // Set when a promoter's ticket type dropped, for the guarantee below.
    let droppedTierId:
      | string
      | null = null

    await databaseSession.withTransaction(
      async () => {
        const schedule =
          await PriceDropSchedule.findOne(
            {
              _id: scheduleId,
              status: "active",
            },
          ).session(databaseSession)

        if (!schedule) {
          throw new Error(
            "Active price-drop schedule not found.",
          )
        }

        const now =
          new Date()

        if (
          schedule.startAt > now
        ) {
          throw new Error(
            "Price-drop schedule has not started.",
          )
        }

        if (
          schedule.endAt <= now &&
          (
            !schedule.nextDropAt ||
            schedule.nextDropAt >
            schedule.endAt
          )
        ) {
          throw new Error(
            "Price-drop schedule has ended.",
          )
        }

        if (
          schedule.nextDropAt &&
          schedule.nextDropAt > now
        ) {
          throw new Error(
            "The next price drop is not due yet.",
          )
        }

        result =
          schedule.scope ===
            "resale_listing"
            ? await applyToTicketTockListing(
              schedule,
              now,
              databaseSession,
            )
            : schedule.scope ===
              "external_resale_listing"
              ? await applyToOtherAppListing(
                schedule,
                now,
                databaseSession,
              )
              : await applyToTicketTier(
                schedule,
                now,
                databaseSession,
              )

        droppedTierId =
          schedule.scope ===
            "resale_listing" ||
          schedule.scope ===
            "external_resale_listing"
            ? null
            : schedule.ticketTierId?.toString() ??
            null
      },
    )

    if (!result) {
      throw new Error(
        "The price drop could not be applied.",
      )
    }

    // Price-drop guarantee: earlier buyers get the difference as
    // TockCredit. After the drop is saved, so a problem here never undoes
    // the drop; it is safe to run again for the same drop.
    if (
      droppedTierId &&
      result.applied
    ) {
      await grantPriceDropCredits({
        ticketTierId:
          droppedTierId,
        newPrice:
          result.currentPrice,
      }).catch(
        (error: unknown) => {
          console.error(
            "Price-drop guarantee credit failed:",
            error,
          )
        },
      )
    }

    return result
  } finally {
    await databaseSession.endSession()
  }
}
