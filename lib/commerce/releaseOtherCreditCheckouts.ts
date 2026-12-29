// lib/commerce/releaseOtherCreditCheckouts.ts
//
// A buyer who goes to Stripe with TockCredit on and then comes back (browser
// Back, closes the tab, changes their mind) leaves that checkout open, with
// the credit held on it until it runs out (30+ minutes). When they start a
// new checkout with TockCredit on, the old one is given up: its Stripe page
// is closed first, so it can no longer be paid at the lower price, then its
// tickets and credit are released (lib/commerce/releaseCheckoutOrder.ts).

import { Types } from "mongoose"

import { dbConnect } from "@/lib/dbConnect"
import { releaseCheckoutOrder } from "@/lib/commerce/releaseCheckoutOrder"
import { stripe } from "@/lib/stripe"
import Order from "@/models/Order"
import TockCreditSpend from "@/models/TockCreditSpend"

export async function releaseOtherCreditCheckouts({
  customerId,
  exceptOrderId,
}: {
  customerId: string
  exceptOrderId: string
}): Promise<string[]> {
  if (!Types.ObjectId.isValid(customerId)) {
    return []
  }

  await dbConnect()

  const heldSpends =
    await TockCreditSpend.find({
      userId: new Types.ObjectId(customerId),
      status: "held",
      orderId: { $ne: new Types.ObjectId(exceptOrderId) },
    })
      .select("orderId")
      .lean()

  if (heldSpends.length === 0) {
    return []
  }

  const orders =
    await Order.find({
      _id: {
        $in: heldSpends.map((spend) => spend.orderId),
      },
      customerId: new Types.ObjectId(customerId),
      status: { $in: ["pending", "checkout_created"] },
    })
      .select("stripeCheckoutSessionId")
      .lean()

  const released: string[] = []

  for (const order of orders) {
    const orderId =
      order._id.toString()

    if (order.stripeCheckoutSessionId) {
      try {
        const checkoutSession =
          await stripe.checkout.sessions.retrieve(
            order.stripeCheckoutSessionId,
          )

        if (checkoutSession.status === "complete") {
          // Paid (or being paid): the webhook finishes it. Leave it.
          continue
        }

        if (checkoutSession.status === "open") {
          await stripe.checkout.sessions.expire(
            order.stripeCheckoutSessionId,
          )
        }
      } catch (error) {
        // Not sure the old page is closed: keep its credit held rather
        // than risk the same credit paying for two orders.
        console.error(
          "Could not close an earlier TockCredit checkout:",
          orderId,
          error,
        )

        continue
      }
    }

    try {
      await releaseCheckoutOrder(orderId)

      released.push(orderId)
    } catch (error) {
      // The new checkout still goes ahead, with whatever credit is free.
      console.error(
        "Could not release an earlier TockCredit checkout:",
        orderId,
        error,
      )
    }
  }

  return released
}
