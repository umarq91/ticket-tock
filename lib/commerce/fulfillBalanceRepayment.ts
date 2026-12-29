import mongoose, {
  Types,
} from "mongoose"
import type Stripe from "stripe"

import {
  dbConnect,
} from "@/lib/dbConnect"
import BalanceRepayment from "@/models/BalanceRepayment"
import LedgerEntry from "@/models/LedgerEntry"
import { syncNotifications } from "@/lib/notifications/sync"

interface FulfillBalanceRepaymentParams {
  checkoutSession:
    Stripe.Checkout.Session
  paymentIntent:
    Stripe.PaymentIntent
  charge:
    Stripe.Charge
  balanceTransaction:
    Stripe.BalanceTransaction
}

export async function fulfillBalanceRepayment({
  checkoutSession,
  paymentIntent,
  charge,
  balanceTransaction,
}: FulfillBalanceRepaymentParams) {
  const repaymentId =
    checkoutSession.metadata
      ?.repaymentId ??
    paymentIntent.metadata
      ?.repaymentId

  if (
    !repaymentId ||
    !Types.ObjectId.isValid(
      repaymentId,
    )
  ) {
    throw new Error(
      "invalid_balance_repayment_id",
    )
  }

  await dbConnect()

  const databaseSession =
    await mongoose.startSession()

  try {
    await databaseSession.withTransaction(
      async () => {
        const repayment =
          await BalanceRepayment.findById(
            repaymentId,
          ).session(
            databaseSession,
          )

        if (!repayment) {
          throw new Error(
            "balance_repayment_not_found",
          )
        }

        if (
          repayment.status ===
          "succeeded"
        ) {
          return
        }

        if (
          checkoutSession.payment_status !==
            "paid" &&
          paymentIntent.status !==
            "succeeded"
        ) {
          throw new Error(
            "balance_repayment_not_paid",
          )
        }

        if (
          checkoutSession.amount_total !==
          repayment.amount
        ) {
          throw new Error(
            "balance_repayment_amount_mismatch",
          )
        }

        if (
          checkoutSession.currency
            ?.toUpperCase() !==
          repayment.currency
        ) {
          throw new Error(
            "balance_repayment_currency_mismatch",
          )
        }

        const paidAt =
          new Date()

        await LedgerEntry.updateOne(
          {
            idempotencyKey:
              `balance-repayment:${repayment._id}`,
          },
          {
            $setOnInsert: {
              promoterId:
                repayment.promoterId,
              orderId:
                null,
              paymentId:
                null,
              settlementId:
                null,
              eventId:
                null,
              type:
                "balance_repayment",
              amount:
                repayment.amount,
              currency:
                repayment.currency,
              status:
                "available",
              descriptionCode:
                "balance_repayment",
              idempotencyKey:
                `balance-repayment:${repayment._id}`,
              availableAt:
                paidAt,
              heldUntil:
                null,
              settledAt:
                null,
              reversedEntryId:
                null,
              stripeObjectId:
                charge.id,
              metadata: {
                repaymentId:
                  repayment._id.toString(),
                stripeFeeAbsorbedByPlatform:
                  true,
              },
            },
          },
          {
            upsert:
              true,
            session:
              databaseSession,
          },
        )

        repayment.status =
          "succeeded"
        repayment.stripeCheckoutSessionId =
          checkoutSession.id
        repayment.stripePaymentIntentId =
          paymentIntent.id
        repayment.stripeChargeId =
          charge.id
        repayment.stripeBalanceTransactionId =
          balanceTransaction.id
        repayment.stripeFee =
          balanceTransaction.fee
        repayment.failureReason =
          null
        repayment.paidAt =
          paidAt

        await repayment.save({
          session:
            databaseSession,
        })
      },
    )
  } finally {
    await databaseSession.endSession()
  }

  await syncNotifications("balance_repayment", repaymentId)
}