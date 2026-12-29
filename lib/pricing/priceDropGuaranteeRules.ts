// lib/pricing/priceDropGuaranteeRules.ts
//
// The pure rules behind the price-drop guarantee and the "drops left" line
// on the event page, kept apart from the database so they can be tested.

import {
  calculateNextPrice,
} from "@/lib/pricing/calculateNextPrice"
import type {
  PriceDropTrigger,
  PriceDropType,
} from "@/types/price-drop"

// Tickets that earn credit when their price drops: still held by the buyer.
export const GUARANTEE_TICKET_STATUSES = [
  "active",
  "listed_for_resale",
  "used",
] as const

// Tickets whose credit no longer counts in the balance: refunded, on the way
// to a refund, cancelled or disputed. If a refund request is turned down the
// ticket goes back to active and its credit counts again.
export const CREDIT_VOID_TICKET_STATUSES = [
  "refund_requested",
  "refund_pending",
  "refunded",
  "cancelled",
  "disputed",
] as const

// How much more credit a ticket earns at a new, lower price. The total
// credit for a ticket is never more than what was paid minus the current
// price, and never more than the cap (the service fee paid for that ticket:
// TicketTock gives back up to its own fee). So several drops add up exactly,
// a repeated drop adds nothing, and nobody can get back more than the fee.
export function creditToAdd({
  paidPrice,
  newPrice,
  alreadyCredited,
  cap,
}: {
  paidPrice: number
  newPrice: number
  alreadyCredited: number
  cap: number
}) {
  const covered =
    Math.min(
      Math.max(0, paidPrice - newPrice),
      Math.max(0, cap),
    )

  return Math.max(
    0,
    Math.round(
      covered - alreadyCredited,
    ),
  )
}

// The service fee paid for one ticket of an order line: the line's fee
// split evenly, or, for an old order line without one, the fee rate applied
// to the ticket price. Rounded down, so the cap never exceeds what was paid.
export function serviceFeePerTicket({
  lineServiceFee,
  quantity,
  unitPrice,
  feeRateBps,
}: {
  lineServiceFee?: number | null
  quantity?: number | null
  unitPrice: number
  feeRateBps?: number | null
}) {
  if (
    typeof lineServiceFee === "number" &&
    typeof quantity === "number" &&
    quantity > 0
  ) {
    return Math.max(
      0,
      Math.floor(lineServiceFee / quantity),
    )
  }

  return Math.max(
    0,
    Math.floor(
      (unitPrice * (feeRateBps ?? 0)) /
        10_000,
    ),
  )
}

// When credit from an event can be spent: once the event has taken place
// (its end, or its start when no end is set). Until then it shows as
// "unlocks after the event", which also stops buy-credit-then-chargeback.
export function creditUnlocksAt({
  startsAt,
  endsAt,
}: {
  startsAt: Date
  endsAt?: Date | null
}) {
  return endsAt ?? startsAt
}

// How many more drops a ticket type can have before it reaches its floor,
// its maximum number of drops, or (for time-only schedules) the end of the
// schedule, and the price it ends at: the lowest it can really go, which is
// above the floor when the schedule ends first. Capped at 99 drops.
export function projectRemainingDrops({
  currentPrice,
  minimumPrice,
  dropType,
  dropValue,
  trigger,
  nextDropAt,
  intervalMinutes,
  endAt,
  maximumDrops,
  totalDropsApplied,
}: {
  currentPrice: number
  minimumPrice: number
  dropType: PriceDropType
  dropValue: number
  trigger: PriceDropTrigger
  nextDropAt: Date | null
  intervalMinutes?: number | null
  endAt: Date
  maximumDrops?: number | null
  totalDropsApplied: number
}) {
  let count = 0
  let price = currentPrice
  let at =
    nextDropAt?.getTime() ?? null

  while (count < 99) {
    if (price <= minimumPrice) {
      break
    }

    if (
      typeof maximumDrops === "number" &&
      totalDropsApplied + count >=
      maximumDrops
    ) {
      break
    }

    if (trigger === "time") {
      if (
        at === null ||
        at > endAt.getTime()
      ) {
        break
      }

      at +=
        (intervalMinutes ?? 0) *
        60_000

      if (!intervalMinutes) {
        price =
          calculateNextPrice({
            currentPrice: price,
            minimumPrice,
            dropType,
            dropValue,
          })

        count += 1
        break
      }
    }

    price =
      calculateNextPrice({
        currentPrice: price,
        minimumPrice,
        dropType,
        dropValue,
      })

    count += 1
  }

  return {
    dropsLeft: count,
    lowestPrice: price,
  }
}

export function countDropsLeft(
  params: Parameters<typeof projectRemainingDrops>[0],
) {
  return projectRemainingDrops(params).dropsLeft
}
