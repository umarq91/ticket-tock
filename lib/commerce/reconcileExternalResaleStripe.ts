// External TockTrade payments are not primary Order/Payment records. Route
// their Stripe webhooks separately so chargebacks never bypass payout holds.
import type Stripe from "stripe"
import { Types } from "mongoose"
import { stripe } from "@/lib/stripe"
import { syncNotifications } from "@/lib/notifications/sync"
import ExternalResaleOrder from "@/models/ExternalResaleOrder"

const intentId = (intent: string | { id: string } | null | undefined) =>
  typeof intent === "string" ? intent : intent?.id

export async function reconcileExternalResaleDispute(dispute: Stripe.Dispute) {
  let paymentIntent = intentId(dispute.payment_intent)
  if (!paymentIntent) {
    const chargeId = typeof dispute.charge === "string" ? dispute.charge : dispute.charge.id
    paymentIntent = intentId((await stripe.charges.retrieve(chargeId)).payment_intent)
  }
  if (!paymentIntent) return false
  const order = await ExternalResaleOrder.findOne({ stripePaymentIntentId: paymentIntent })
    .select("_id currency").lean()
  if (!order) return false

  // Webhooks may arrive out of order. Retrieve the current Stripe state.
  const current = await stripe.disputes.retrieve(dispute.id)
  if (current.currency.toUpperCase() !== order.currency.toUpperCase()) {
    throw new Error("external_dispute_currency_mismatch")
  }
  const blocked = !["won", "warning_closed"].includes(current.status)
  await ExternalResaleOrder.updateOne(
    { _id: order._id },
    { $set: { stripeDisputeId: current.id, stripeDisputeStatus: current.status, stripeDisputeBlocked: blocked } },
  )
  // Never show a blocked order as ready for an offline payment.
  if (blocked) {
    await ExternalResaleOrder.updateOne(
      { _id: order._id, status: "payout_due", stripeDisputeBlocked: true },
      { $set: { status: "delivered" } },
    )
  }
  await syncNotifications("resale_order", order._id)
  return true
}

export async function reconcileExternalResaleRefund(refund: Stripe.Refund) {
  if (refund.metadata?.checkoutType !== "external_resale") return false
  const orderId = refund.metadata.externalResaleOrderId
  if (!Types.ObjectId.isValid(orderId ?? "")) throw new Error("external_refund_order_missing")
  const current = await stripe.refunds.retrieve(refund.id)
  const order = await ExternalResaleOrder.findById(orderId).lean()
  if (!order || intentId(current.payment_intent) !== order.stripePaymentIntentId ||
      current.currency.toUpperCase() !== order.currency.toUpperCase() ||
      current.amount !== order.buyerTotal) throw new Error("external_refund_mismatch")
  await ExternalResaleOrder.updateOne(
    { _id: order._id, refundedAt: null },
    {
      $set: {
        stripeRefundId: current.id,
        stripeRefundStatus: current.status,
        ...(current.status === "succeeded" ? { status: "refunded", refundedAt: new Date() } : {}),
      },
    },
  )
  await syncNotifications("resale_order", order._id)
  return true
}
