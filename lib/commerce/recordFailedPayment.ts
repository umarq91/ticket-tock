// lib/commerce/recordFailedPayment.ts

import type Stripe from "stripe"

import {
  dbConnect,
} from "@/lib/dbConnect"
import Order from "@/models/Order"
import Payment from "@/models/Payment"

export async function recordFailedPayment(
  paymentIntent:
    Stripe.PaymentIntent,
) {
  const orderId =
    paymentIntent.metadata
      ?.orderId

  if (!orderId) {
    return
  }

  await dbConnect()

  const error =
    paymentIntent
      .last_payment_error

  await Promise.all([
    Payment.updateOne(
      {
        orderId,
      },

      {
        $set: {
          status: "failed",

          stripePaymentIntentId:
            paymentIntent.id,

          failureCode:
            error?.code ??
            null,

          failureMessage:
            error?.message ??
            null,
        },
      },
    ),

    Order.updateOne(
      {
        _id: orderId,

        status: {
          $in: [
            "pending",
            "checkout_created",
            "processing",
          ],
        },
      },

      {
        $set: {
          status:
            "payment_failed",
        },
      },
    ),
  ])
}