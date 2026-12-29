// lib/pricing/tockCreditSpending.ts
//
// Spending TockCredit (rules in lib/pricing/tockCreditRules.ts). Credit is
// held on an order when checkout starts, marked spent when the order is
// paid (lib/commerce/fulfillPaidOrder.ts), released when the checkout runs
// out, and given back by refunds. TicketTock funds it: the promoter is
// still paid on the full price.

import mongoose, {
  Types,
  type ClientSession,
} from "mongoose"
import type Stripe from "stripe"

import { dbConnect } from "@/lib/dbConnect"
import {
  CREDIT_VOID_TICKET_STATUSES,
  creditUnlocksAt,
} from "@/lib/pricing/priceDropGuaranteeRules"
import {
  allocateCredit,
  creditExpiresAt,
  creditShareOfRefund,
  creditToApply,
  returnToAllocations,
  type SpendableCredit,
} from "@/lib/pricing/tockCreditRules"
import Event from "@/models/Event"
import Order from "@/models/Order"
import Ticket from "@/models/Ticket"
import TicketRefund from "@/models/TicketRefund"
import TockCredit from "@/models/TockCredit"
import TockCreditSpend from "@/models/TockCreditSpend"
import TockCreditWallet from "@/models/TockCreditWallet"
import type {
  CommerceCurrency,
  RefundStatus,
} from "@/types/commerce"

export interface CreditEntryState {
  creditId: string
  currency: CommerceCurrency
  eventId: string
  // Smallest currency unit, still available (earned minus spent/held).
  remaining: number
  earnedAt: Date
  expiresAt: Date
  unlocksAt: Date | null
  expiryReminderSentAt: Date | null
}

// Every credit of a customer that still counts (its ticket wasn't
// refunded or cancelled), with what is left of it after spends and holds.
export async function getCreditEntries(
  userId: string,
  {
    session,
    currency,
    openCheckoutsCountAsAvailable = false,
  }: {
    session?: ClientSession
    currency?: CommerceCurrency
    // For showing the balance: credit held by an unpaid checkout counts as
    // still there, because starting a new checkout frees it
    // (lib/commerce/releaseOtherCreditCheckouts.ts). Never for spending.
    openCheckoutsCountAsAvailable?: boolean
  } = {},
): Promise<CreditEntryState[]> {
  if (!Types.ObjectId.isValid(userId)) {
    return []
  }

  await dbConnect()

  const userObjectId =
    new Types.ObjectId(userId)

  const credits =
    await TockCredit.find({
      userId: userObjectId,
      ...(currency ? { currency } : {}),
    })
      .select(
        "ticketId eventId currency amount createdAt expiryReminderSentAt",
      )
      .session(session ?? null)
      .lean()

  if (credits.length === 0) {
    return []
  }

  const [
    tickets,
    spends,
    events,
  ] = await Promise.all([
    Ticket.find({
      _id: {
        $in: credits.map((credit) => credit.ticketId),
      },
    })
      .select("status")
      .session(session ?? null)
      .lean(),

    TockCreditSpend.find({
      userId: userObjectId,
      status: openCheckoutsCountAsAvailable
        ? "spent"
        : { $in: ["held", "spent"] },
    })
      .select("allocations")
      .session(session ?? null)
      .lean(),

    Event.find({
      _id: {
        $in: credits.map((credit) => credit.eventId),
      },
    })
      .select("startsAt endsAt")
      .session(session ?? null)
      .lean(),
  ])

  const voidTicketIds =
    new Set(
      tickets
        .filter((ticket) =>
          (CREDIT_VOID_TICKET_STATUSES as readonly string[]).includes(
            ticket.status,
          ),
        )
        .map((ticket) => ticket._id.toString()),
    )

  const foundTicketIds =
    new Set(
      tickets.map((ticket) => ticket._id.toString()),
    )

  const used =
    new Map<string, number>()

  for (const spend of spends) {
    for (const allocation of spend.allocations) {
      const key =
        allocation.creditId.toString()

      used.set(
        key,
        (used.get(key) ?? 0) +
          allocation.amount -
          allocation.returned,
      )
    }
  }

  const unlockByEvent =
    new Map(
      events.map((event) => [
        event._id.toString(),
        creditUnlocksAt({
          startsAt: event.startsAt,
          endsAt: event.endsAt,
        }),
      ]),
    )

  return credits
    .filter((credit) => {
      const ticketId =
        credit.ticketId.toString()

      return (
        foundTicketIds.has(ticketId) &&
        !voidTicketIds.has(ticketId)
      )
    })
    .map((credit) => ({
      creditId:
        credit._id.toString(),
      currency:
        credit.currency,
      eventId:
        credit.eventId.toString(),
      remaining:
        Math.max(
          0,
          credit.amount -
            (used.get(credit._id.toString()) ?? 0),
        ),
      earnedAt:
        credit.createdAt,
      expiresAt:
        creditExpiresAt(credit.createdAt),
      // An event that no longer exists can't take place: stays locked.
      unlocksAt:
        unlockByEvent.get(
          credit.eventId.toString(),
        ) ?? null,
      expiryReminderSentAt:
        credit.expiryReminderSentAt ?? null,
    }))
}

// Can be spent now: unlocked (its event has taken place), not expired,
// something left.
export function isSpendable(
  entry: CreditEntryState,
  now: Date,
) {
  return (
    entry.remaining > 0 &&
    !!entry.unlocksAt &&
    entry.unlocksAt <= now &&
    entry.expiresAt > now
  )
}

export async function getSpendableCredits(
  userId: string,
  currency: CommerceCurrency,
  now = new Date(),
  session?: ClientSession,
): Promise<SpendableCredit[]> {
  const entries =
    await getCreditEntries(userId, {
      session,
      currency,
    })

  return entries
    .filter((entry) => isSpendable(entry, now))
    .map((entry) => ({
      creditId: entry.creditId,
      remaining: entry.remaining,
      expiresAt: entry.expiresAt,
    }))
}

export class TockCreditError extends Error {
  constructor(
    public code: string,
  ) {
    super(code)
    this.name = "TockCreditError"
  }
}

// Holds the customer's ready credit on an unpaid order, up to its total,
// and records it on the order. Safe to call again for the same order: it
// returns what is already held. Two checkouts at once can't use the same
// credit (the wallet row makes their transactions conflict).
export async function holdTockCreditForOrder({
  orderId,
  customerId,
  now = new Date(),
}: {
  orderId: string
  customerId: string
  now?: Date
}): Promise<number> {
  await dbConnect()

  const databaseSession =
    await mongoose.startSession()

  try {
    let applied = 0

    await databaseSession.withTransaction(
      async () => {
        applied = 0

        await TockCreditWallet.updateOne(
          {
            userId:
              new Types.ObjectId(customerId),
          },
          {
            $inc: { version: 1 },
          },
          {
            upsert: true,
            session: databaseSession,
          },
        )

        const order =
          await Order.findOne({
            _id: orderId,
            customerId,
          }).session(databaseSession)

        if (!order) {
          throw new TockCreditError("order_not_found")
        }

        const existing =
          await TockCreditSpend.findOne({
            orderId: order._id,
          }).session(databaseSession)

        if (existing && existing.status !== "released") {
          applied =
            existing.amount

          return
        }

        if (
          !["pending", "checkout_created"].includes(
            order.status,
          ) ||
          order.stripeCheckoutSessionId
        ) {
          // Already sent to the card: don't change what it will charge.
          return
        }

        if (existing) {
          // Switched off earlier in this checkout, now back on.
          await TockCreditSpend.deleteOne(
            { _id: existing._id },
            { session: databaseSession },
          )
        }

        const credits =
          await getSpendableCredits(
            customerId,
            order.currency,
            now,
            databaseSession,
          )

        const target =
          creditToApply({
            orderTotal: order.total,
            available:
              credits.reduce(
                (sum, credit) => sum + credit.remaining,
                0,
              ),
            currency: order.currency,
          })

        const allocations =
          allocateCredit(credits, target)

        const amount =
          allocations.reduce(
            (sum, allocation) => sum + allocation.amount,
            0,
          )

        if (amount <= 0) {
          return
        }

        await TockCreditSpend.create(
          [
            {
              userId: order.customerId,
              orderId: order._id,
              currency: order.currency,
              amount,
              returned: 0,
              status: "held",
              allocations:
                allocations.map((allocation) => ({
                  creditId:
                    new Types.ObjectId(allocation.creditId),
                  amount: allocation.amount,
                  returned: 0,
                })),
            },
          ],
          {
            session: databaseSession,
          },
        )

        order.tockCreditApplied = amount

        await order.save({
          session: databaseSession,
        })

        applied = amount
      },
    )

    return applied
  } finally {
    await databaseSession.endSession()
  }
}

// When the customer last spent TockCredit on a ticket they kept (a fully
// refunded order doesn't count), for "All used" on the TockCredit card.
export async function getLastTockCreditUse(
  userId: string,
): Promise<Date | null> {
  if (!Types.ObjectId.isValid(userId)) {
    return null
  }

  await dbConnect()

  const spend =
    await TockCreditSpend.findOne({
      userId: new Types.ObjectId(userId),
      status: "spent",
      $expr: { $lt: ["$returned", "$amount"] },
    })
      .sort({ spentAt: -1 })
      .select("spentAt")
      .lean()

  return spend?.spentAt ?? null
}

// The order was paid: its held credit is now spent.
export async function markTockCreditSpent(
  orderId: Types.ObjectId | string,
  session: ClientSession,
) {
  await TockCreditSpend.updateOne(
    {
      orderId,
      status: "held",
    },
    {
      $set: {
        status: "spent",
        spentAt: new Date(),
      },
    },
    {
      session,
    },
  )
}

// The checkout ran out or was cancelled: the credit is free again.
export async function releaseTockCredit(
  orderId: Types.ObjectId | string,
  session?: ClientSession,
) {
  await TockCreditSpend.updateOne(
    {
      orderId,
      status: "held",
    },
    {
      $set: {
        status: "released",
        releasedAt: new Date(),
      },
    },
    {
      session: session ?? undefined,
    },
  )
}

// A refund gives `amount` of the order's credit back, to the credits it
// came from. Returns what was actually given back.
export async function returnTockCredit({
  orderId,
  amount,
  session,
}: {
  orderId: Types.ObjectId | string
  amount: number
  session: ClientSession
}) {
  if (amount <= 0) {
    return 0
  }

  const spend =
    await TockCreditSpend.findOne({
      orderId,
      status: "spent",
    }).session(session)

  if (!spend) {
    return 0
  }

  const result =
    returnToAllocations(
      spend.allocations.map((allocation) => ({
        creditId: allocation.creditId.toString(),
        amount: allocation.amount,
        returned: allocation.returned,
      })),
      amount,
    )

  spend.allocations.forEach((allocation, index) => {
    allocation.returned =
      result.allocations[index].returned
  })

  spend.returned += result.returned

  await spend.save({
    session,
  })

  return result.returned
}

// How much of an order's credit has already gone back through refunds.
export async function creditReturnedForOrder(
  orderId: Types.ObjectId | string,
  session?: ClientSession,
) {
  const spend =
    await TockCreditSpend.findOne({
      orderId,
    })
      .select("returned")
      .session(session ?? null)
      .lean()

  return spend?.returned ?? 0
}

// Refunds still counting against an order (not rejected, failed or
// cancelled).
const LIVE_REFUND_STATUSES: RefundStatus[] = [
  "approved",
  "processing",
  "pending",
  "requires_action",
  "succeeded",
]

// For the admin refund screen: what each order's refund split needs, so
// it can show how much goes back as TockCredit and to the card before
// approving (same rule as splitRefund, via creditShareOfRefund). Orders
// paid without TockCredit are left out.
export interface RefundCreditContext {
  orderTotal: number
  creditApplied: number
  creditAlreadyReturned: number
  amountAlreadyRefunded: number
}

export async function refundCreditContexts(
  orders: {
    _id: Types.ObjectId
    total: number
    tockCreditApplied?: number | null
  }[],
): Promise<Map<string, RefundCreditContext>> {
  const withCredit =
    orders.filter(
      (order) => (order.tockCreditApplied ?? 0) > 0,
    )

  const contexts =
    new Map<string, RefundCreditContext>()

  if (withCredit.length === 0) {
    return contexts
  }

  const live =
    await TicketRefund.find({
      orderId: {
        $in: withCredit.map((order) => order._id),
      },
      status: { $in: LIVE_REFUND_STATUSES },
    })
      .select("orderId amount creditAmount")
      .lean()

  for (const order of withCredit) {
    const others =
      live.filter(
        (refund) =>
          refund.orderId.toString() ===
          order._id.toString(),
      )

    contexts.set(order._id.toString(), {
      orderTotal: order.total,
      creditApplied: order.tockCreditApplied ?? 0,
      creditAlreadyReturned:
        others.reduce(
          (sum, other) => sum + (other.creditAmount ?? 0),
          0,
        ),
      amountAlreadyRefunded:
        others.reduce(
          (sum, other) => sum + other.amount,
          0,
        ),
    })
  }

  return contexts
}

// How a refund of `amount` on an order splits between TockCredit and the
// card, counting the order's other refunds. Credit goes back in proportion
// to how the order was paid, and the last refund settles the rest.
export async function splitRefund({
  order,
  refundId,
  amount,
  session,
}: {
  order: {
    _id: Types.ObjectId
    total: number
    tockCreditApplied?: number | null
  }
  refundId: Types.ObjectId | string
  amount: number
  session: ClientSession
}) {
  const creditApplied =
    order.tockCreditApplied ?? 0

  if (creditApplied <= 0) {
    return {
      creditAmount: 0,
      cardAmount: amount,
      creditLeft: 0,
    }
  }

  const others =
    await TicketRefund.find({
      orderId: order._id,
      _id: { $ne: refundId },
      status: { $in: LIVE_REFUND_STATUSES },
    })
      .select("amount creditAmount")
      .session(session)
      .lean()

  const creditAlreadyReturned =
    others.reduce(
      (sum, other) => sum + (other.creditAmount ?? 0),
      0,
    )

  const amountAlreadyRefunded =
    others.reduce(
      (sum, other) => sum + other.amount,
      0,
    )

  const creditAmount =
    creditShareOfRefund({
      orderTotal: order.total,
      creditApplied,
      creditAlreadyReturned,
      refundAmount: amount,
      amountAlreadyRefunded,
    })

  return {
    creditAmount,
    cardAmount: amount - creditAmount,
    creditLeft:
      Math.max(0, creditApplied - creditAlreadyReturned),
  }
}

// A refund with nothing for the card: settled at once, through the same
// path as a Stripe refund (lib/commerce/reconcileStripeRefund.ts).
export function creditOnlyRefund(
  refundRequestId: string,
): Stripe.Refund {
  return {
    id: `tockcredit_refund_${refundRequestId}`,
    object: "refund",
    status: "succeeded",
    amount: 0,
    metadata: {
      refundRequestId,
    },
  } as unknown as Stripe.Refund
}
