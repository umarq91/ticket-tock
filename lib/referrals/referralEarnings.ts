// lib/referrals/referralEarnings.ts
//
// TockMission earnings in the database: recorded after a ticket order is
// paid, reduced or reversed when the order is refunded or charged back,
// released from "pending" to "available" once the event is over plus the
// hold period, and held or reversed by an admin.
//
// Every function here is safe to run again for the same order (idempotent)
// and does nothing while TOCKMISSION_ENABLED is off.

import "server-only"

import { Types } from "mongoose"
import type Stripe from "stripe"

import { dbConnect } from "@/lib/dbConnect"
import { TOCKMISSION_ENABLED } from "@/lib/features"
import { syncNotifications } from "@/lib/notifications/sync"
import Event from "@/models/Event"
import Order from "@/models/Order"
import Payment from "@/models/Payment"
import Referral from "@/models/Referral"
import TicketRefund from "@/models/TicketRefund"
import ReferralEarning, {
  type IReferralEarning,
  type ReferralEarningSource,
} from "@/models/ReferralEarning"
import User from "@/models/User"

import { deriveEarningStatus } from "./balance"
import {
  calculateReferralEarning,
  getTargetReversedAmount,
} from "./calculateReferralEarning"
import { TOCKMISSION_CONFIG } from "./config"

const DAY_MS = 24 * 60 * 60 * 1000

const EARNABLE_ORDER_STATUSES = new Set([
  "paid",
  "partially_refunded",
  "refunded",
  "disputed",
])

function isDuplicateKeyError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: number }).code === 11000
  )
}

function statusOf(earning: Pick<
  IReferralEarning,
  "amount" | "reversedAmount" | "paidAmount" | "clawbackRecovered" | "releasedAt" | "heldByAdmin"
>) {
  return deriveEarningStatus({
    amount: earning.amount,
    reversedAmount: earning.reversedAmount,
    paidAmount: earning.paidAmount,
    clawbackRecovered: earning.clawbackRecovered,
    released: Boolean(earning.releasedAt),
    heldByAdmin: earning.heldByAdmin,
  })
}

export function buildEarningIdempotencyKey(
  orderId: string,
  source: ReferralEarningSource,
  referrerId: string,
) {
  return `tockmission:order:${orderId}:${source}:${referrerId}`
}

// Records the referral earnings for one paid order: one for whoever
// referred the buyer, and one for whoever referred the promoter running the
// event (stacking is allowed). Returns how many new earnings were created.
export async function recordReferralEarningsForOrder(orderId: string) {
  if (!TOCKMISSION_ENABLED || !Types.ObjectId.isValid(orderId)) {
    return 0
  }

  await dbConnect()

  const order = await Order.findById(orderId)
    .select("currency total subtotal customerServiceFee taxTotal refundedAmount disputedAmount status customerId promoterId eventId paidAt")
    .lean()

  if (!order || !EARNABLE_ORDER_STATUSES.has(order.status) || order.customerServiceFee <= 0) {
    return 0
  }

  const payment = await Payment.findOne({ orderId: order._id })
    .select("_id amountCaptured stripeFee stripeNet")
    .lean()

  if (!payment || payment.stripeFee === null || payment.stripeNet === null || !payment.amountCaptured) {
    return 0
  }

  const [buyer, promoter, event] = await Promise.all([
    User.findById(order.customerId).select("referredByUserId").lean(),
    User.findById(order.promoterId).select("role promoterStatus referredByUserId").lean(),
    Event.findById(order.eventId).select("startsAt endsAt").lean(),
  ])

  if (!event) {
    return 0
  }

  const candidates: {
    source: ReferralEarningSource
    referrerId: Types.ObjectId
    referredUserId: Types.ObjectId
  }[] = []

  if (buyer?.referredByUserId) {
    candidates.push({
      source: "referred_buyer",
      referrerId: buyer.referredByUserId,
      referredUserId: order.customerId,
    })
  }

  if (
    promoter?.role === "promoter" &&
    promoter.referredByUserId &&
    // No earning on your own purchase at an event you referred.
    !promoter.referredByUserId.equals(order.customerId)
  ) {
    candidates.push({
      source: "referred_promoter_event",
      referrerId: promoter.referredByUserId,
      referredUserId: order.promoterId,
    })
  }

  if (candidates.length === 0) {
    return 0
  }

  const breakdown = calculateReferralEarning({
    order: {
      currency: order.currency,
      total: order.total,
      customerServiceFee: order.customerServiceFee,
      taxTotal: order.taxTotal,
    },
    payment: {
      amountCaptured: payment.amountCaptured,
      stripeFee: payment.stripeFee,
      stripeNet: payment.stripeNet,
    },
    config: TOCKMISSION_CONFIG,
  })

  if (breakdown.amount <= 0) {
    return 0
  }

  const eventEndAt = event.endsAt ?? event.startsAt
  const availableAt = new Date(eventEndAt.getTime() + TOCKMISSION_CONFIG.holdDays * DAY_MS)

  let created = 0

  for (const candidate of candidates) {
    const referral = await Referral.findOne({
      kind: "user",
      referredUserId: candidate.referredUserId,
      referrerId: candidate.referrerId,
    })
      .select("_id")
      .lean()

    if (!referral) {
      continue
    }

    try {
      await ReferralEarning.create({
        referrerId: candidate.referrerId,
        referralId: referral._id,
        referredUserId: candidate.referredUserId,
        source: candidate.source,
        orderId: order._id,
        paymentId: payment._id,
        eventId: order.eventId,
        promoterId: order.promoterId,
        currency: "USD",
        amount: breakdown.amount,
        reversedAmount: 0,
        paidAmount: 0,
        clawbackRecovered: 0,
        status: "pending",
        breakdown,
        eventEndAt,
        availableAt,
        releasedAt: null,
        heldByAdmin: false,
        heldReason: null,
        manuallyReversed: false,
        adminNote: null,
        reversals: [],
        payoutIds: [],
        idempotencyKey: buildEarningIdempotencyKey(
          order._id.toString(),
          candidate.source,
          candidate.referrerId.toString(),
        ),
      })

      created += 1
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error
      }
    }

    if (candidate.source === "referred_promoter_event" && promoter?.promoterStatus === "approved") {
      await grantLifetimeZeroCommission({
        referrerId: candidate.referrerId,
        referralId: referral._id,
      })
    }
  }

  // An order refunded or disputed before we got here.
  await syncReferralEarningsForOrder(order._id.toString())

  return created
}

// Promoter perk: a promoter who brings in a verified (approved) promoter
// that then sells tickets gets 0% platform commission for life. Only once.
export async function grantLifetimeZeroCommission({
  referrerId,
  referralId,
}: {
  referrerId: Types.ObjectId
  referralId: Types.ObjectId
}) {
  if (!TOCKMISSION_ENABLED) {
    return false
  }

  const result = await User.updateOne(
    { _id: referrerId, role: "promoter", lifetimeZeroCommissionAt: null },
    {
      $set: {
        platformCommissionRateBps: 0,
        lifetimeZeroCommissionAt: new Date(),
        lifetimeZeroCommissionReferralId: referralId,
      },
    },
  )

  return result.modifiedCount === 1
}

// Brings an order's earnings in line with the order now: refunds reduce
// them proportionally, an open chargeback reverses them in full, a won
// dispute brings them back. Paid earnings that get reversed are recovered
// from the referrer's next withdrawal (lib/referrals/balance.ts).
export async function syncReferralEarningsForOrder(orderId: string) {
  if (!TOCKMISSION_ENABLED || !Types.ObjectId.isValid(orderId)) {
    return 0
  }

  await dbConnect()

  const order = await Order.findById(orderId)
    .select("subtotal taxTotal refundedAmount disputedAmount status")
    .lean()

  if (!order) {
    return 0
  }

  const earnings = await ReferralEarning.find({ orderId: order._id })

  let changed = 0

  for (const earning of earnings) {
    const target = getTargetReversedAmount({
      amount: earning.amount,
      order,
      manuallyReversed: earning.manuallyReversed,
    })

    if (target === earning.reversedAmount) {
      continue
    }

    const delta = target - earning.reversedAmount
    const reason =
      order.disputedAmount > 0 || order.status === "disputed"
        ? "chargeback"
        : delta > 0
          ? "refund"
          : "dispute_won"

    earning.reversals.push({ amount: delta, reason, createdAt: new Date() })
    earning.reversedAmount = target
    earning.status = statusOf(earning)

    await earning.save()
    changed += 1
  }

  if (changed > 0) {
    for (const referrerId of new Set(earnings.map((earning) => earning.referrerId.toString()))) {
      await syncNotifications("referral_earnings", referrerId)
    }
  }

  return changed
}

// Hourly: earnings whose event ended more than the hold period ago become
// available. Held earnings are released too but can't be withdrawn while
// the hold stays on.
export async function releaseDueReferralEarnings(now = new Date(), limit = 500) {
  if (!TOCKMISSION_ENABLED) {
    return 0
  }

  await dbConnect()

  const due = await ReferralEarning.find({
    releasedAt: null,
    availableAt: { $lte: now },
  })
    .sort({ availableAt: 1 })
    .limit(limit)

  for (const earning of due) {
    earning.releasedAt = now
    earning.status = statusOf(earning)
    await earning.save()
  }

  for (const referrerId of new Set(due.map((earning) => earning.referrerId.toString()))) {
    await syncNotifications("referral_earnings", referrerId)
  }

  return due.length
}

export type AdminEarningAction = "hold" | "release_hold" | "reverse" | "restore"

export async function applyAdminEarningAction({
  earningId,
  action,
  note,
}: {
  earningId: string
  action: AdminEarningAction
  note: string | null
}) {
  if (!TOCKMISSION_ENABLED || !Types.ObjectId.isValid(earningId)) {
    return null
  }

  await dbConnect()

  const earning = await ReferralEarning.findById(earningId)

  if (!earning) {
    return null
  }

  if (action === "hold") {
    earning.heldByAdmin = true
    earning.heldReason = note
  } else if (action === "release_hold") {
    earning.heldByAdmin = false
    earning.heldReason = null
  } else if (action === "reverse") {
    earning.manuallyReversed = true
  } else if (action === "restore") {
    earning.manuallyReversed = false
  }

  if (note) {
    earning.adminNote = note
  }

  await earning.save()

  if (action === "reverse" || action === "restore") {
    await syncReferralEarningsForOrder(earning.orderId.toString())
    return ReferralEarning.findById(earningId).lean()
  }

  earning.status = statusOf(earning)
  await earning.save()

  await syncNotifications("referral_earnings", earning.referrerId)

  return earning.toObject()
}

// Called after the existing order flows (payment, refund, dispute). Never
// throws: a TockMission problem must not break ticket sales or refunds.
export async function runReferralOrderHook(
  kind: "paid" | "changed",
  orderId: string | null | undefined,
) {
  if (!TOCKMISSION_ENABLED || !orderId) {
    return
  }

  try {
    if (kind === "paid") {
      await recordReferralEarningsForOrder(orderId)
    } else {
      await syncReferralEarningsForOrder(orderId)
    }
  } catch (error) {
    console.error("TockMission order hook failed:", { kind, orderId, error })
  }
}

// Which ticket order a Stripe refund or dispute belongs to (null for resale
// and other payments, which TockMission doesn't earn on).
export async function findOrderIdForStripeObject(
  object: Stripe.Refund | Stripe.Dispute,
): Promise<string | null> {
  if (!TOCKMISSION_ENABLED) {
    return null
  }

  try {
    await dbConnect()

    if (object.object === "refund") {
      const refundRequestId = object.metadata?.refundRequestId

      if (!refundRequestId || !Types.ObjectId.isValid(refundRequestId)) {
        return null
      }

      const refund = await TicketRefund.findById(refundRequestId).select("orderId").lean()
      return refund?.orderId?.toString() ?? null
    }

    const chargeId = typeof object.charge === "string" ? object.charge : object.charge?.id

    if (!chargeId) {
      return null
    }

    const payment = await Payment.findOne({ stripeChargeId: chargeId }).select("orderId").lean()
    return payment?.orderId?.toString() ?? null
  } catch (error) {
    console.error("TockMission order lookup failed:", error)
    return null
  }
}
