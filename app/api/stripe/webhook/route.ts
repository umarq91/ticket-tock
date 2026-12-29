// app/api/stripe/webhook/route.ts

import type {
  NextRequest,
} from "next/server"
import type Stripe from "stripe"
import {
  NextResponse,
} from "next/server"

import {
  fulfillPaidOrder,
} from "@/lib/commerce/fulfillPaidOrder"
import {
  recordFailedPayment,
} from "@/lib/commerce/recordFailedPayment"
import {
  releaseCheckoutOrder,
} from "@/lib/commerce/releaseCheckoutOrder"
import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  stripe,
} from "@/lib/stripe"
import StripeWebhookEvent from "@/models/StripeWebhookEvent"
import { reconcileExternalResaleDispute, reconcileExternalResaleRefund } from "@/lib/commerce/reconcileExternalResaleStripe"
import { reconcileStripeRefund } from "@/lib/commerce/reconcileStripeRefund"
import { reconcileStripeDispute } from "@/lib/commerce/reconcileStripeDispute"
import { updateBalanceRepaymentStatus } from "@/lib/commerce/updateBalanceRepaymentStatus"
import { fulfillBalanceRepayment } from "@/lib/commerce/fulfillBalanceRepayment"
import { fulfillResaleOrder } from "@/lib/commerce/fulfillResaleOrder"
import { refundLatePaymentForCancelledEvent } from "@/lib/events/cancelEvent"
import { releaseResaleOrder } from "@/lib/commerce/releaseResaleOrder"
import { expireExternalResaleOrder, fulfillExternalResaleOrder } from "@/lib/commerce/externalResale"
import { reconcileResellerPayoutRefund } from "@/lib/commerce/reconcileResellerPayoutRefund"
import {
  findOrderIdForStripeObject,
  runReferralOrderHook,
} from "@/lib/referrals/referralEarnings"

export const runtime =
  "nodejs"

const WEBHOOK_PROCESSING_TIMEOUT_MS =
  10 * 60 * 1000

async function getPaymentObjects(
  checkoutSession:
    Stripe.Checkout.Session,
) {
  const paymentIntentId =
    typeof checkoutSession.payment_intent ===
      "string"
      ? checkoutSession.payment_intent
      : checkoutSession
        .payment_intent?.id

  if (!paymentIntentId) {
    throw new Error(
      "Checkout Session has no PaymentIntent.",
    )
  }

  const paymentIntent =
    await stripe.paymentIntents.retrieve(
      paymentIntentId,
      {
        expand: [
          "latest_charge.balance_transaction",
        ],
      },
    )

  let charge:
    | Stripe.Charge
    | null = null

  if (
    typeof paymentIntent.latest_charge ===
    "string"
  ) {
    charge =
      await stripe.charges.retrieve(
        paymentIntent.latest_charge,
        {
          expand: [
            "balance_transaction",
          ],
        },
      )
  } else {
    charge =
      paymentIntent.latest_charge
  }

  if (!charge) {
    throw new Error(
      "PaymentIntent has no Charge.",
    )
  }

  let balanceTransaction:
    | Stripe.BalanceTransaction
    | null = null

  if (
    typeof charge.balance_transaction ===
    "string"
  ) {
    balanceTransaction =
      await stripe.balanceTransactions.retrieve(
        charge.balance_transaction,
      )
  } else {
    balanceTransaction =
      charge.balance_transaction
  }

  if (!balanceTransaction) {
    throw new Error(
      "Charge has no balance transaction.",
    )
  }

  return {
    paymentIntent,
    charge,
    balanceTransaction,
  }
}

async function processStripeEvent(
  event: Stripe.Event,
) {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const checkoutSession =
        event.data
          .object as
        Stripe.Checkout.Session

      if (
        checkoutSession.payment_status !==
        "paid"
      ) {
        return
      }

      // Before the payment details are fetched: Stripe can add the balance
      // transaction seconds after the payment, and these orders don't need it.
      if (
        checkoutSession.metadata
          ?.checkoutType ===
        "external_resale"
      ) {
        await fulfillExternalResaleOrder(
          checkoutSession,
          typeof checkoutSession.payment_intent === "string"
            ? checkoutSession.payment_intent
            : checkoutSession.payment_intent?.id ?? null,
        )

        return
      }

      const {
        paymentIntent,
        charge,
        balanceTransaction,
      } =
        await getPaymentObjects(
          checkoutSession,
        )

      if (
        checkoutSession.metadata
          ?.checkoutType ===
        "ticket_resale"
      ) {
        await fulfillResaleOrder({
          checkoutSession,
          paymentIntent,
          charge,
          balanceTransaction,
        })

        // Paid at the same moment the event was cancelled: refund it now.
        await refundLatePaymentForCancelledEvent({
          resaleOrderId:
            checkoutSession.metadata
              ?.resaleOrderId ?? null,
        })

        return
      }

      if (
        checkoutSession.metadata
          ?.checkoutType ===
        "balance_repayment"
      ) {
        await fulfillBalanceRepayment({
          checkoutSession,
          paymentIntent,
          charge,
          balanceTransaction,
        })

        return
      }

      await fulfillPaidOrder({
        checkoutSession,
        paymentIntent,
        charge,
        balanceTransaction,
      })

      // TockMission (off unless TOCKMISSION_ENABLED): referral earnings for
      // this order. Never throws.
      await runReferralOrderHook(
        "paid",
        checkoutSession.metadata
          ?.orderId ??
        paymentIntent.metadata
          ?.orderId,
      )

      // Paid at the same moment the event was cancelled: refund it now.
      await refundLatePaymentForCancelledEvent({
        orderId:
          checkoutSession.metadata
            ?.orderId ??
          paymentIntent.metadata
            ?.orderId ??
          null,
      })

      return
    }

    case "checkout.session.expired": {
      const checkoutSession =
        event.data
          .object as
        Stripe.Checkout.Session

      if (
        checkoutSession.metadata
          ?.checkoutType ===
        "external_resale"
      ) {
        const externalOrderId =
          checkoutSession.metadata
            ?.externalResaleOrderId

        if (externalOrderId) {
          await expireExternalResaleOrder(
            externalOrderId,
          )
        }

        return
      }

      if (
        checkoutSession.metadata
          ?.checkoutType ===
        "ticket_resale"
      ) {
        const resaleOrderId =
          checkoutSession.metadata
            ?.resaleOrderId

        if (resaleOrderId) {
          await releaseResaleOrder({
            resaleOrderId,
            status:
              "expired",
          })
        }

        return
      }

      if (
        checkoutSession.metadata
          ?.checkoutType ===
        "balance_repayment"
      ) {
        const repaymentId =
          checkoutSession.metadata
            ?.repaymentId

        if (repaymentId) {
          await updateBalanceRepaymentStatus({
            repaymentId,
            status:
              "expired",
          })
        }

        return
      }

      const orderId =
        checkoutSession.metadata
          ?.orderId

      if (orderId) {
        await releaseCheckoutOrder(
          orderId,
        )
      }

      return
    }

    case "checkout.session.async_payment_failed": {
      const checkoutSession =
        event.data
          .object as
        Stripe.Checkout.Session

      if (
        checkoutSession.metadata
          ?.checkoutType ===
        "ticket_resale"
      ) {
        const resaleOrderId =
          checkoutSession.metadata
            ?.resaleOrderId

        if (resaleOrderId) {
          await releaseResaleOrder({
            resaleOrderId,
            status:
              "payment_failed",
          })
        }

        return
      }

      if (
        checkoutSession.metadata
          ?.checkoutType ===
        "balance_repayment"
      ) {
        const repaymentId =
          checkoutSession.metadata
            ?.repaymentId

        if (repaymentId) {
          await updateBalanceRepaymentStatus({
            repaymentId,
            status:
              "failed",
            failureReason:
              "async_payment_failed",
          })
        }

        return
      }

      const paymentIntentId =
        typeof checkoutSession.payment_intent ===
          "string"
          ? checkoutSession.payment_intent
          : checkoutSession
            .payment_intent
            ?.id

      if (paymentIntentId) {
        const paymentIntent =
          await stripe.paymentIntents.retrieve(
            paymentIntentId,
          )

        await recordFailedPayment(
          paymentIntent,
        )
      }

      const orderId =
        checkoutSession.metadata
          ?.orderId

      if (orderId) {
        await releaseCheckoutOrder(
          orderId,
        )
      }

      return
    }

    case "payment_intent.payment_failed": {
      const paymentIntent =
        event.data
          .object as
        Stripe.PaymentIntent

      if (
        paymentIntent.metadata
          ?.checkoutType ===
        "ticket_resale"
      ) {
        const resaleOrderId =
          paymentIntent.metadata
            ?.resaleOrderId

        if (resaleOrderId) {
          await releaseResaleOrder({
            resaleOrderId,
            status:
              "payment_failed",
          })
        }

        return
      }

      if (
        paymentIntent.metadata
          ?.checkoutType ===
        "balance_repayment"
      ) {
        const repaymentId =
          paymentIntent.metadata
            ?.repaymentId

        if (repaymentId) {
          await updateBalanceRepaymentStatus({
            repaymentId,
            status:
              "failed",
            failureReason:
              paymentIntent
                .last_payment_error
                ?.message ??
              "payment_failed",
          })
        }

        return
      }

      await recordFailedPayment(
        paymentIntent,
      )

      return
    }

    case "refund.created":
    case "refund.updated":
    case "refund.failed": {
      const refund =
        event.data
          .object as
        Stripe.Refund

      if (
        refund.metadata
          ?.refundType ===
        "event_cancellation_resale"
      ) {
        // Recorded when it was sent. A failure needs an admin's attention.
        if (refund.status === "failed") {
          console.error(
            "Resale refund for a cancelled event failed:",
            refund.metadata
              ?.resaleOrderId,
            refund.failure_reason,
          )
        }

        return
      }

      if (
        refund.metadata
          ?.refundType ===
        "reseller_payout"
      ) {
        await reconcileResellerPayoutRefund(
          refund,
        )

        return
      }

      if (await reconcileExternalResaleRefund(refund)) return

      await reconcileStripeRefund(
        refund,
      )

      // TockMission: reduce or reverse this order's referral earnings.
      await runReferralOrderHook(
        "changed",
        await findOrderIdForStripeObject(
          refund,
        ),
      )

      return
    }

    case "charge.dispute.created":
    case "charge.dispute.updated":
    case "charge.dispute.closed":
    case "charge.dispute.funds_reinstated":
    case "charge.dispute.funds_withdrawn": {
      const dispute =
        event.data
          .object as
        Stripe.Dispute

      if (await reconcileExternalResaleDispute(dispute)) return

      await reconcileStripeDispute(
        dispute,
      )

      // TockMission: chargebacks reverse referral earnings; a won dispute
      // brings them back.
      await runReferralOrderHook(
        "changed",
        await findOrderIdForStripeObject(
          dispute,
        ),
      )

      return
    }

    default:
      return
  }
}

export async function POST(
  request: NextRequest,
) {
  const signature =
    request.headers.get(
      "stripe-signature",
    )

  const webhookSecret =
    process.env
      .STRIPE_WEBHOOK_SECRET

  if (
    !signature ||
    !webhookSecret
  ) {
    return NextResponse.json(
      {
        received: false,
      },
      {
        status: 400,
      },
    )
  }

  const rawBody =
    await request.text()

  let event:
    Stripe.Event

  try {
    event =
      stripe.webhooks.constructEvent(
        rawBody,
        signature,
        webhookSecret,
      )
  } catch (error) {
    console.error(
      "Invalid Stripe webhook:",
      error,
    )

    return NextResponse.json(
      {
        received: false,
      },
      {
        status: 400,
      },
    )
  }

  await dbConnect()

  const existing =
    await StripeWebhookEvent.findOne({
      stripeEventId:
        event.id,
    })

  if (
    existing?.status ===
    "processed"
  ) {
    return NextResponse.json({
      received: true,
      duplicate: true,
    })
  }

  const staleBefore =
    new Date(
      Date.now() -
      WEBHOOK_PROCESSING_TIMEOUT_MS,
    )

  let webhookRecord:
    typeof existing = null

  if (!existing) {
    try {
      webhookRecord =
        await StripeWebhookEvent.create({
          stripeEventId:
            event.id,

          type:
            event.type,

          status:
            "processing",

          attempts: 1,

          errorMessage:
            null,

          processedAt:
            null,

          stripeCreatedAt:
            new Date(
              event.created *
              1000,
            ),
        })
    } catch (error) {
      const duplicateKey =
        error !== null &&
        typeof error ===
        "object" &&
        "code" in error &&
        error.code === 11000

      if (duplicateKey) {
        return NextResponse.json(
          {
            received: false,
            processing: true,
          },
          {
            status: 409,
          },
        )
      }

      console.error(
        "Stripe webhook record creation failed:",
        error,
      )

      return NextResponse.json(
        {
          received: false,
        },
        {
          status: 500,
        },
      )
    }
  } else if (
    existing.status ===
    "processing"
  ) {
    webhookRecord =
      await StripeWebhookEvent.findOneAndUpdate(
        {
          _id:
            existing._id,

          status:
            "processing",

          updatedAt: {
            $lte:
              staleBefore,
          },
        },
        {
          $inc: {
            attempts: 1,
          },

          $set: {
            errorMessage:
              null,

            processedAt:
              null,
          },
        },
        {
          new: true,
        },
      )

    if (!webhookRecord) {
      return NextResponse.json(
        {
          received: false,
          processing: true,
        },
        {
          status: 409,
        },
      )
    }
  } else {
    webhookRecord =
      await StripeWebhookEvent.findOneAndUpdate(
        {
          _id:
            existing._id,

          status:
            "failed",
        },
        {
          $set: {
            status:
              "processing",

            errorMessage:
              null,

            processedAt:
              null,
          },

          $inc: {
            attempts: 1,
          },
        },
        {
          new: true,
        },
      )

    if (!webhookRecord) {
      return NextResponse.json(
        {
          received: false,
          processing: true,
        },
        {
          status: 409,
        },
      )
    }
  }

  if (!webhookRecord) {
    return NextResponse.json(
      {
        received: false,
      },
      {
        status: 500,
      },
    )
  }

  try {
    await processStripeEvent(
      event,
    )

    webhookRecord.status =
      "processed"

    webhookRecord.processedAt =
      new Date()

    await webhookRecord.save()

    return NextResponse.json({
      received: true,
    })
  } catch (error) {
    console.error(
      "Stripe webhook processing failed:",
      error,
    )

    webhookRecord.status =
      "failed"

    webhookRecord.errorMessage =
      error instanceof Error
        ? error.message
        : "Unknown webhook error"

    await webhookRecord.save()

    return NextResponse.json(
      {
        received: false,
      },
      {
        status: 500,
      },
    )
  }
}