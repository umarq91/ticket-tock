// lib/commerce/reconcileStripeRefund.ts

import mongoose, {
  Types,
} from "mongoose"
import type Stripe from "stripe"

import {
  dbConnect,
} from "@/lib/dbConnect"
import InventoryReservation from "@/models/InventoryReservation"
import LedgerEntry from "@/models/LedgerEntry"
import Order from "@/models/Order"
import Payment from "@/models/Payment"
import Settlement from "@/models/Settlement"
import Ticket from "@/models/Ticket"
import TicketRefund from "@/models/TicketRefund"
import TicketTier from "@/models/TicketTier"
import EarlyPayoutRequest from "@/models/EarlyPayoutRequest"
import { returnTockCredit } from "@/lib/pricing/tockCreditSpending"
import { syncNotifications } from "@/lib/notifications/sync"

export async function reconcileStripeRefund(
  stripeRefund:
    Stripe.Refund,
) {
  const refundRequestId =
    stripeRefund.metadata
      ?.refundRequestId

  if (
    !refundRequestId ||
    !Types.ObjectId.isValid(
      refundRequestId,
    )
  ) {
    return
  }

  await dbConnect()

  const databaseSession =
    await mongoose.startSession()

  let promoterId: Types.ObjectId | null = null

  try {
    await databaseSession.withTransaction(
      async () => {
        const refund =
          await TicketRefund.findById(
            refundRequestId,
          ).session(
            databaseSession,
          )

        if (!refund) {
          return
        }

        promoterId = refund.promoterId

        // Late news about an attempt that failed before an admin tried again:
        // the new attempt is under way, so it must not be marked as failed.
        if (
          (stripeRefund.status === "failed" || stripeRefund.status === "canceled") &&
          refund.stripeRefundId !== stripeRefund.id &&
          refund.approvedAt &&
          stripeRefund.created * 1000 < refund.approvedAt.getTime() - 60_000
        ) {
          return
        }

        refund.stripeRefundId =
          stripeRefund.id

        if (
          stripeRefund.status ===
          "failed" ||
          stripeRefund.status ===
          "canceled"
        ) {
          if (
            refund.status !==
            "succeeded"
          ) {
            refund.status =
              stripeRefund.status ===
                "canceled"
                ? "cancelled"
                : "failed"

            refund.failureReason =
              stripeRefund.failure_reason ??
              "refund_failed"

            refund.failedAt =
              new Date()

            await Ticket.updateMany(
              {
                _id: {
                  $in:
                    refund.ticketIds,
                },

                status:
                  "refund_pending",
              },

              {
                $set: {
                  status:
                    "active",
                },
              },

              {
                session:
                  databaseSession,
              },
            )
          }

          await refund.save({
            session:
              databaseSession,
          })

          return
        }

        if (
          stripeRefund.status !==
          "succeeded"
        ) {
          refund.status =
            stripeRefund.status ===
              "requires_action"
              ? "requires_action"
              : "pending"

          await refund.save({
            session:
              databaseSession,
          })

          return
        }

        if (
          refund.status ===
          "succeeded"
        ) {
          return
        }

        const [
          order,
          payment,
          tickets,
        ] = await Promise.all([
          Order.findById(
            refund.orderId,
          ).session(
            databaseSession,
          ),

          Payment.findById(
            refund.paymentId,
          ).session(
            databaseSession,
          ),

          Ticket.find({
            _id: {
              $in:
                refund.ticketIds,
            },
          }).session(
            databaseSession,
          ),
        ])

        if (
          !order ||
          !payment ||
          tickets.length !==
          refund.ticketIds.length
        ) {
          throw new Error(
            "Refund records are incomplete.",
          )
        }

        const originalLedgerEntries =
          await LedgerEntry.find({
            orderId:
              order._id,
            type: {
              $in: [
                "ticket_sale",
                "platform_commission",
                "processing_fee",
                "tax",
              ],
            },
          })
            .select(
              "_id settlementId status",
            )
            .session(
              databaseSession,
            )

        const settlementIds = [
          ...new Set(
            originalLedgerEntries
              .map(
                (entry) =>
                  entry.settlementId
                    ?.toString(),
              )
              .filter(
                (
                  settlementId,
                ): settlementId is string =>
                  Boolean(
                    settlementId,
                  ),
              ),
          ),
        ]

        const relatedSettlements =
          settlementIds.length > 0
            ? await Settlement.find({
              _id: {
                $in:
                  settlementIds,
              },
            }).session(
              databaseSession,
            )
            : []

        const unresolvedSettlement =
          relatedSettlements.find(
            (settlement) =>
              settlement.status ===
              "processing" ||
              settlement.status ===
              "failed",
          )

        if (unresolvedSettlement) {
          throw new Error(
            "refund_settlement_requires_reconciliation",
          )
        }

        for (
          const settlement of
          relatedSettlements
        ) {
          if (
            settlement.status !==
            "pending"
          ) {
            continue
          }

          const cancellation =
            await Settlement.updateOne(
              {
                _id:
                  settlement._id,
                status:
                  "pending",
              },
              {
                $set: {
                  status:
                    "cancelled",
                  failureCode:
                    "refund_before_transfer",
                  failureMessage:
                    "Settlement cancelled because an included order was refunded before transfer.",
                },
              },
              {
                session:
                  databaseSession,
              },
            )

          if (
            cancellation.modifiedCount !==
            1
          ) {
            throw new Error(
              "refund_settlement_cancellation_conflict",
            )
          }

          await LedgerEntry.updateMany(
            {
              settlementId:
                settlement._id,
              status:
                "held",
            },
            {
              $set: {
                settlementId:
                  null,
                status:
                  "available",
                settledAt:
                  null,
              },
            },
            {
              session:
                databaseSession,
            },
          )
        }

        const requiresRecovery =
          relatedSettlements.some(
            (settlement) =>
              settlement.status ===
              "transferred",
          ) ||
          originalLedgerEntries.some(
            (entry) =>
              entry.status ===
              "settled",
          )

        const recoveryAmount =
          requiresRecovery
            ? Math.max(
              0,
              refund.ticketSubtotal -
              refund.commissionRefund -
              refund.taxAmount +
              refund.serviceFeeAmount,
            )
            : 0

        const quantityByTier =
          new Map<
            string,
            number
          >()

        for (
          const ticket of
          tickets
        ) {
          const tierId =
            ticket.ticketTierId.toString()

          quantityByTier.set(
            tierId,

            (
              quantityByTier.get(
                tierId,
              ) ?? 0
            ) + 1,
          )
        }

        for (
          const [
            tierId,
            quantity,
          ] of quantityByTier
        ) {
          await TicketTier.updateOne(
            {
              _id: tierId,

              soldQuantity: {
                $gte:
                  quantity,
              },
            },

            {
              $inc: {
                soldQuantity:
                  -quantity,

                version: 1,
              },

              $set: {
                status:
                  "active",
              },
            },

            {
              session:
                databaseSession,
            },
          )
        }

        await Ticket.updateMany(
          {
            _id: {
              $in:
                refund.ticketIds,
            },

            status:
              "refund_pending",
          },

          {
            $set: {
              status:
                "refunded",

              refundedAt:
                new Date(),
            },
          },

          {
            session:
              databaseSession,
          },
        )

        const ledgerEntries = [
          {
            type: "refund",

            amount:
              -refund.ticketSubtotal,

            descriptionCode:
              "ticket_refund",

            idempotencyKey:
              `refund:${refund._id}:ticket_refund`,
          },

          {
            type:
              "commission_refund",

            amount:
              refund.commissionRefund,

            descriptionCode:
              "commission_refund",

            idempotencyKey:
              `refund:${refund._id}:commission_refund`,
          },
        ] as const

        for (
          const entry of
          ledgerEntries
        ) {
          await LedgerEntry.updateOne(
            {
              idempotencyKey:
                entry.idempotencyKey,
            },

            {
              $setOnInsert: {
                promoterId:
                  refund.promoterId,

                orderId:
                  refund.orderId,

                paymentId:
                  refund.paymentId,

                eventId:
                  refund.eventId,

                settlementId:
                  null,

                type:
                  entry.type,

                amount:
                  entry.amount,

                currency:
                  refund.currency,

                status:
                  "available",

                descriptionCode:
                  entry.descriptionCode,

                idempotencyKey:
                  entry.idempotencyKey,

                availableAt:
                  new Date(),

                heldUntil:
                  null,

                settledAt:
                  null,

                reversedEntryId:
                  null,

                stripeObjectId:
                  stripeRefund.id,

                metadata: {
                  refundRequestId:
                    refund._id.toString(),
                  requiresRecovery,
                  recoveryAmount,
                },
              },
            },

            {
              upsert: true,
              session:
                databaseSession,
            },
          )
        }

        if (
          refund.serviceFeeAmount >
          0
        ) {
          await LedgerEntry.updateOne(
            {
              idempotencyKey:
                `refund:${refund._id}:service_fee_refund`,
            },
            {
              $setOnInsert: {
                promoterId:
                  refund.promoterId,

                orderId:
                  refund.orderId,

                paymentId:
                  refund.paymentId,

                eventId:
                  refund.eventId,

                settlementId:
                  null,

                type:
                  "service_fee_refund",

                amount:
                  -refund.serviceFeeAmount,

                currency:
                  refund.currency,

                status:
                  "available",

                descriptionCode:
                  "service_fee_refund",

                idempotencyKey:
                  `refund:${refund._id}:service_fee_refund`,

                availableAt:
                  new Date(),

                heldUntil:
                  null,

                settledAt:
                  null,

                reversedEntryId:
                  null,

                stripeObjectId:
                  stripeRefund.id,

                metadata: {
                  refundRequestId:
                    refund._id.toString(),

                  requiresRecovery,

                  recoveryAmount:
                    0,

                  chargedToPromoter:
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
        }

        if (
          refund.taxAmount > 0
        ) {
          await LedgerEntry.updateOne(
            {
              idempotencyKey:
                `refund:${refund._id}:tax`,
            },

            {
              $setOnInsert: {
                promoterId:
                  refund.promoterId,

                orderId:
                  refund.orderId,

                paymentId:
                  refund.paymentId,

                eventId:
                  refund.eventId,

                type: "tax",

                amount:
                  refund.taxAmount,

                currency:
                  refund.currency,

                status:
                  "available",

                descriptionCode:
                  "tax_refund",

                idempotencyKey:
                  `refund:${refund._id}:tax`,

                availableAt:
                  new Date(),

                stripeObjectId:
                  stripeRefund.id,

                metadata: {
                  refundRequestId:
                    refund._id.toString(),
                  requiresRecovery,
                  recoveryAmount:
                    0,
                },
              },
            },

            {
              upsert: true,
              session:
                databaseSession,
            },
          )
        }

        const previousSuccessfulRefunds =
          await TicketRefund.find({
            orderId:
              order._id,

            _id: {
              $ne:
                refund._id,
            },

            status:
              "succeeded",
          })
            .select(
              "ticketSubtotal taxAmount",
            )
            .session(
              databaseSession,
            )
            .lean()

        const previouslyRefundedTicketAmount =
          previousSuccessfulRefunds.reduce(
            (
              total,
              previousRefund,
            ) =>
              total +
              previousRefund
                .ticketSubtotal +
              previousRefund
                .taxAmount,
            0,
          )

        const refundedTicketAmount =
          previouslyRefundedTicketAmount +
          refund.ticketSubtotal +
          refund.taxAmount

        const refundableOrderTotal =
          order.subtotal +
          order.taxTotal

        order.refundedAmount +=
          refund.amount

        order.status =
          refundedTicketAmount >=
            refundableOrderTotal
            ? "refunded"
            : "partially_refunded"

        if (
          order.status ===
          "refunded"
        ) {
          order.refundedAt =
            new Date()
        }

        // The card gets back what it paid; TockCredit goes back as credit,
        // to the credits it came from, with their original expiry.
        const creditAmount =
          refund.creditAmount ?? 0

        payment.amountRefunded +=
          refund.amount -
          creditAmount

        if (creditAmount > 0) {
          await returnTockCredit({
            orderId:
              order._id,
            amount:
              creditAmount,
            session:
              databaseSession,
          })
        }

        payment.status =
          payment.amountRefunded >=
            payment.amountCaptured
            ? "refunded"
            : "partially_refunded"

        refund.status =
          "succeeded"

        refund.completedAt =
          new Date()

        refund.requiresRecovery =
          requiresRecovery

        await Promise.all([
          order.save({
            session:
              databaseSession,
          }),

          payment.save({
            session:
              databaseSession,
          }),

          refund.save({
            session:
              databaseSession,
          }),
        ])

        await EarlyPayoutRequest.updateMany(
          {
            promoterId:
              refund.promoterId,
            currency:
              refund.currency,
            status:
              "requested",
          },
          {
            $set: {
              status:
                "cancelled",
              completedAt:
                new Date(),
              failureReason:
                "balance_changed_after_refund",
            },
          },
          {
            session:
              databaseSession,
          },
        )
      },
    )
  } finally {
    await databaseSession.endSession()
  }

  await syncNotifications("ticket_refund", refundRequestId)
  // The refund may have cancelled an early payout request.
  await syncNotifications("early_payout", promoterId)
}