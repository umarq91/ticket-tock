import {
  Types,
} from "mongoose"
import type Stripe from "stripe"

import {
  dbConnect,
} from "@/lib/dbConnect"
import ResellerPayout from "@/models/ResellerPayout"
import { syncNotifications } from "@/lib/notifications/sync"

export async function reconcileResellerPayoutRefund(
  refund: Stripe.Refund,
) {
  await dbConnect()

  const payoutId =
    refund.metadata
      ?.resellerPayoutId

  const payout =
    payoutId &&
    Types.ObjectId.isValid(
      payoutId,
    )
      ? await ResellerPayout.findById(
        payoutId,
      )
      : await ResellerPayout.findOne({
        stripeRefundId:
          refund.id,
      })

  if (!payout) {
    throw new Error(
      "reseller_payout_not_found",
    )
  }

  if (
    refund.amount !==
    payout.amount
  ) {
    throw new Error(
      "reseller_payout_amount_mismatch",
    )
  }

  if (
    refund.currency.toUpperCase() !==
    payout.currency
  ) {
    throw new Error(
      "reseller_payout_currency_mismatch",
    )
  }

  payout.stripeRefundId =
    refund.id

  if (
    refund.status ===
    "succeeded"
  ) {
    payout.status =
      "succeeded"

    payout.paidAt =
      new Date()

    payout.failedAt =
      null

    payout.failureReason =
      null
  } else if (
    refund.status ===
    "failed"
  ) {
    payout.status =
      "failed"

    payout.failedAt =
      new Date()

    payout.failureReason =
      refund.failure_reason ??
      "stripe_refund_failed"
  } else if (
    refund.status ===
    "canceled"
  ) {
    payout.status =
      "cancelled"

    payout.cancelledAt =
      new Date()

    payout.failureReason =
      "stripe_refund_cancelled"
  } else {
    payout.status =
      "processing"

    payout.failureReason =
      null
  }

  await payout.save()
  await syncNotifications("reseller_payout", payout._id)

  return {
    payoutId:
      payout._id.toString(),

    status:
      payout.status,

    stripeRefundId:
      payout.stripeRefundId,
  }
}