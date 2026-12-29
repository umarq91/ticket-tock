// lib/commerce/approvedRefund.ts
//
// Sending a ticket refund to Stripe, the first time or again after it failed.
import "server-only"

import type Stripe from "stripe"

import { stripe } from "@/lib/stripe"
import TicketRefund, { type ITicketRefund } from "@/models/TicketRefund"

// A refund Stripe has accepted for this record and that has not failed.
export async function findExistingStripeRefund({
  paymentIntentId,
  metadataKey,
  metadataValue,
}: {
  paymentIntentId: string
  metadataKey: string
  metadataValue: string
}) {
  const refunds = await stripe.refunds.list({ payment_intent: paymentIntentId, limit: 100 })
  return refunds.data.find(candidate =>
    candidate.metadata?.[metadataKey] === metadataValue &&
    candidate.status !== "failed" &&
    candidate.status !== "canceled") ?? null
}

/**
 * Sends an approved refund. `failedAt` is when the last attempt failed, or
 * null the first time. A new Stripe key is used only after a recorded failure:
 * the old key would only repeat the old answer. Stripe may have accepted an
 * attempt whose answer never reached us, so a retry looks for it first and the
 * buyer is never refunded twice.
 */
export async function sendApprovedRefund({ refundId, paymentIntentId, amount, reviewedBy, failedAt }: {
  refundId: string
  paymentIntentId: string
  amount: number
  reviewedBy: string
  failedAt: Date | null
}): Promise<Stripe.Refund> {
  if (failedAt) {
    const existing = await findExistingStripeRefund({
      paymentIntentId, metadataKey: "refundRequestId", metadataValue: refundId,
    })
    if (existing && existing.amount !== amount) {
      throw new Error(`Stripe already has a refund for this request with a different amount (${existing.id}).`)
    }
    if (existing) return existing
  }
  const refund = await stripe.refunds.create(
    {
      payment_intent: paymentIntentId,
      amount,
      reason: "requested_by_customer",
      metadata: { refundRequestId: refundId, reviewedBy },
    },
    { idempotencyKey: `approved-refund-${refundId}${failedAt ? `-${failedAt.getTime()}` : ""}` },
  )
  if (refund.status === "failed" || refund.status === "canceled") {
    throw new Error(refund.failure_reason ?? `Stripe refund ${refund.status}`)
  }
  return refund
}

type RefundTickets = Pick<ITicketRefund, "orderId" | "ticketIds" | "requestedAt"> & { _id: unknown }

/** Another refund for the same tickets has taken this one's place. */
export async function isRefundReplaced(refund: RefundTickets) {
  return Boolean(await TicketRefund.exists({
    _id: { $ne: refund._id },
    orderId: refund.orderId,
    ticketIds: { $in: refund.ticketIds },
    requestedAt: { $gte: refund.requestedAt },
    status: { $nin: ["rejected", "cancelled"] },
  }))
}

/** What an admin has to act on: failed refunds first, then new requests. */
export async function refundsToReview() {
  const [failed, requested] = await Promise.all([
    TicketRefund.find({ status: "failed" }).sort({ failedAt: 1 }).lean(),
    TicketRefund.find({ status: "requested" }).sort({ requestedAt: 1 }).lean(),
  ])
  const replaced = await Promise.all(failed.map(isRefundReplaced))
  return [...failed.filter((_, index) => !replaced[index]), ...requested]
}
