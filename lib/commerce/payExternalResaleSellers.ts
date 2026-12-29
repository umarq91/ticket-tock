// Pays resale sellers: once an order is "payout_due", one
// Stripe transfer to the seller's connected account. Runs from the
// external-resale job. Off unless RESALE_AUTO_PAYOUTS_ENABLED=true; until
// then the money stays held in "payout_due".
//
// Never pays twice:
// - the order moves to "payout_processing" in one conditional update, which
//   refunds, claims and "Mark as paid" all refuse;
// - before each attempt Stripe is asked for a transfer already made for the
//   order, so a lost reply is picked up instead of paid again;
// - only a clear refusal from Stripe puts the order back to "payout_due".

import "server-only"

import type { Types } from "mongoose"
import Stripe from "stripe"

import {
  payoutStartFilter,
  payoutUnfinishedFilter,
} from "@/lib/commerce/externalOrderRules"
import { isConnectAccountReady } from "@/lib/commerce/resaleSellerConnect"
import { stripe } from "@/lib/stripe"
import { syncNotifications } from "@/lib/notifications/sync"
import ExternalResaleOrder, { type IExternalResaleOrder } from "@/models/ExternalResaleOrder"
import PromoterAccount from "@/models/PromoterAccount"

const RETRY_AFTER_MS = 60 * 60 * 1000

type Order = IExternalResaleOrder & { _id: Types.ObjectId }

export function resaleAutoPayoutsEnabled() {
  return process.env.RESALE_AUTO_PAYOUTS_ENABLED === "true"
}

// Stripe answered and refused, so no money moved.
function isDefinitiveRefusal(error: unknown) {
  return error instanceof Stripe.errors.StripeInvalidRequestError ||
    error instanceof Stripe.errors.StripePermissionError ||
    error instanceof Stripe.errors.StripeAuthenticationError
}

async function sendTransfer(order: Order, now: Date) {
  const id = order._id.toString()
  const group = `external-resale-${id}`
  const existing = (await stripe.transfers.list({ transfer_group: group, limit: 1 })).data[0]
  let transferId = existing?.id

  if (!transferId) {
    // Card dispute opened meanwhile: back to held.
    if (order.stripeDisputeBlocked) {
      return refuse(order, "stripe_dispute", now, "delivered")
    }
    const account = await PromoterAccount.findOne({ promoterId: order.sellerId }).lean()
    if (!account || !isConnectAccountReady(account) || account.defaultCurrency !== order.currency) {
      return refuse(order, "seller_payout_account_not_ready", now)
    }
    try {
      transferId = (await stripe.transfers.create(
        {
          amount: order.sellerProceeds,
          currency: order.currency.toLowerCase(),
          destination: account.stripeConnectedAccountId,
          transfer_group: group,
          description: `Ticket-Tock resale ${id}`,
          metadata: { checkoutType: "external_resale", externalResaleOrderId: id },
        },
        // A new key after each refusal: Stripe repeats the old answer otherwise.
        { idempotencyKey: `external-resale-payout-${id}-${order.payoutAttempts ?? 0}` },
      )).id
    } catch (error) {
      if (!isDefinitiveRefusal(error)) throw error
      console.error("Resale seller payout refused:", id, error)
      return refuse(order, (error as Stripe.errors.StripeError).code ?? "stripe_refused", now)
    }
  }

  await ExternalResaleOrder.updateOne(
    { _id: order._id, status: "payout_processing" },
    { $set: { status: "paid_out", paidOutAt: now, stripeTransferId: transferId, payoutError: null } },
  )
  return true
}

async function refuse(
  order: Order,
  reason: string,
  now: Date,
  status: "payout_due" | "delivered" = "payout_due",
) {
  await ExternalResaleOrder.updateOne(
    { _id: order._id, status: "payout_processing" },
    {
      $set: {
        status,
        payoutError: reason,
        payoutRetryAt: new Date(now.getTime() + RETRY_AFTER_MS),
      },
      $inc: { payoutAttempts: 1 },
    },
  )
  return false
}

export async function payExternalResaleSellers(now = new Date()) {
  const summary = { paid: 0, failed: 0 }
  if (!resaleAutoPayoutsEnabled()) return summary

  // Interrupted earlier (no clear answer from Stripe), then newly due.
  const waiting = await ExternalResaleOrder.find({
    $or: [payoutUnfinishedFilter(now), payoutStartFilter(now)],
  }).select("_id status").sort({ payoutEligibleAt: 1 }).limit(50).lean()

  for (const { _id, status } of waiting) {
    try {
      const order = await ExternalResaleOrder.findOneAndUpdate(
        {
          _id,
          ...(status === "payout_processing" ? payoutUnfinishedFilter(now) : payoutStartFilter(now)),
        },
        { $set: { status: "payout_processing", payoutStartedAt: now } },
        { new: true },
      ).lean()
      if (!order) continue
      if (await sendTransfer(order, now)) summary.paid += 1
      else summary.failed += 1
      await syncNotifications("resale_order", _id)
    } catch (error) {
      summary.failed += 1
      console.error("Resale seller payout has no clear answer yet:", _id.toString(), error)
    }
  }
  return summary
}
