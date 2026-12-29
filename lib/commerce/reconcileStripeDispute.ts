import mongoose from "mongoose"
import type Stripe from "stripe"

import {
  dbConnect,
} from "@/lib/dbConnect"
import LedgerEntry from "@/models/LedgerEntry"
import EarlyPayoutRequest from "@/models/EarlyPayoutRequest"
import Settlement from "@/models/Settlement"
import Order from "@/models/Order"
import Payment from "@/models/Payment"
import StripeDispute from "@/models/StripeDispute"
import Ticket from "@/models/Ticket"
import { syncNotifications } from "@/lib/notifications/sync"
import type {
  DisputeStatus,
} from "@/types/commerce"

const OPEN_DISPUTE_STATUSES =
  new Set<DisputeStatus>([
    "warning_needs_response",
    "warning_under_review",
    "needs_response",
    "under_review",
  ])

function getStripeChargeId(
  charge:
    | string
    | Stripe.Charge,
) {
  return typeof charge ===
    "string"
    ? charge
    : charge.id
}

function getEvidenceDueBy(
  dispute: Stripe.Dispute,
) {
  const dueBy =
    dispute.evidence_details
      ?.due_by

  return dueBy
    ? new Date(
      dueBy * 1000,
    )
    : null
}

export async function reconcileStripeDispute(
  stripeDispute:
    Stripe.Dispute,
) {
  await dbConnect()

  const stripeChargeId =
    getStripeChargeId(
      stripeDispute.charge,
    )

  const payment =
    await Payment.findOne({
      stripeChargeId,
    })

  if (!payment) {
    throw new Error(
      "Disputed payment was not found.",
    )
  }

  const order =
    await Order.findById(
      payment.orderId,
    )

  if (!order) {
    throw new Error(
      "Disputed order was not found.",
    )
  }

  if (
    stripeDispute.currency.toUpperCase() !==
    order.currency
  ) {
    throw new Error(
      "Dispute currency does not match the order.",
    )
  }

  const disputeBalanceTransactions =
    stripeDispute.balance_transactions ??
    []

  const disputeDebit =
    disputeBalanceTransactions
      .filter(
        (transaction) =>
          transaction.net < 0,
      )
      .reduce(
        (
          total,
          transaction,
        ) =>
          total +
          Math.abs(
            transaction.net,
          ),
        0,
      )

  const disputeCredit =
    disputeBalanceTransactions
      .filter(
        (transaction) =>
          transaction.net > 0,
      )
      .reduce(
        (
          total,
          transaction,
        ) =>
          total +
          transaction.net,
        0,
      )

  const providerExposure =
    Math.min(
      stripeDispute.amount,
      disputeDebit,
    )

  const disputeFee =
    Math.max(
      0,
      disputeDebit -
      providerExposure,
    )

  const status =
    stripeDispute.status as
    DisputeStatus

  const resolvedForPromoter =
    status === "won" ||
    status ===
    "warning_closed" ||
    status === "prevented"

  const existingDispute =
    await StripeDispute.findOne({
      stripeDisputeId:
        stripeDispute.id,
    })

  const databaseSession =
    await mongoose.startSession()

  try {
    await databaseSession.withTransaction(
      async () => {

        const originalLedgerEntries =
          await LedgerEntry.find({
            orderId:
              order._id,

            settlementId: {
              $ne: null,
            },
          })
            .select(
              "_id settlementId status availableAt",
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

        const blockedSettlement =
          relatedSettlements.find(
            (settlement) =>
              settlement.status ===
              "processing" ||
              settlement.status ===
              "failed",
          )

        if (blockedSettlement) {
          throw new Error(
            "dispute_settlement_requires_reconciliation",
          )
        }

        const transferredSettlement =
          relatedSettlements.some(
            (settlement) =>
              settlement.status ===
              "transferred" ||
              settlement.status ===
              "partially_reversed",
          )

        const settledSaleEntry =
          await LedgerEntry.exists({
            orderId:
              order._id,

            status:
              "settled",
          }).session(
            databaseSession,
          )

        const requiresRecovery =
          transferredSettlement ||
          Boolean(
            settledSaleEntry,
          )

        const cancellableSettlementIds =
          relatedSettlements
            .filter(
              (settlement) =>
                settlement.status ===
                "draft" ||
                settlement.status ===
                "pending",
            )
            .map(
              (settlement) =>
                settlement._id,
            )

        if (
          cancellableSettlementIds.length >
          0
        ) {
          await Settlement.updateMany(
            {
              _id: {
                $in:
                  cancellableSettlementIds,
              },

              status: {
                $in: [
                  "draft",
                  "pending",
                ],
              },
            },

            {
              $set: {
                status:
                  "cancelled",

                failureCode:
                  "payment_disputed",

                failureMessage:
                  "Settlement cancelled because an included payment was disputed.",
              },
            },

            {
              session:
                databaseSession,
            },
          )

          const now =
            new Date()

          await LedgerEntry.updateMany(
            {
              settlementId: {
                $in:
                  cancellableSettlementIds,
              },

              status:
                "held",

              availableAt: {
                $ne: null,
                $lte: now,
              },
            },

            {
              $set: {
                settlementId:
                  null,

                status:
                  "available",
              },
            },

            {
              session:
                databaseSession,
            },
          )

          await LedgerEntry.updateMany(
            {
              settlementId: {
                $in:
                  cancellableSettlementIds,
              },

              status:
                "held",
            },

            {
              $set: {
                settlementId:
                  null,

                status:
                  "pending",
              },
            },

            {
              session:
                databaseSession,
            },
          )
        }

        let disputeRecord =
          existingDispute

        if (!disputeRecord) {
          disputeRecord =
            new StripeDispute({
              stripeDisputeId:
                stripeDispute.id,

              stripeChargeId,

              orderId:
                order._id,

              paymentId:
                payment._id,

              customerId:
                order.customerId,

              promoterId:
                order.promoterId,

              eventId:
                order.eventId,

              amount:
                stripeDispute.amount,

              providerExposure,

              disputeFee,

              currency:
                order.currency,

              reason:
                stripeDispute.reason,

              status,

              evidenceDueBy:
                getEvidenceDueBy(
                  stripeDispute,
                ),

              requiresRecovery,

              disputeLedgerEntryId:
                null,

              disputeWonLedgerEntryId:
                null,

              disputeFeeLedgerEntryId:
                null,

              disputeFeeWonLedgerEntryId:
                null,

              resolvedAt:
                null,
            })
        } else {
          disputeRecord.status =
            status

          disputeRecord.amount =
            stripeDispute.amount

          disputeRecord.providerExposure =
            Math.max(
              disputeRecord.providerExposure,
              providerExposure,
            )

          disputeRecord.disputeFee =
            Math.max(
              disputeRecord.disputeFee,
              disputeFee,
            )

          disputeRecord.reason =
            stripeDispute.reason

          disputeRecord.evidenceDueBy =
            getEvidenceDueBy(
              stripeDispute,
            )

          disputeRecord.requiresRecovery =
            disputeRecord.requiresRecovery ||
            requiresRecovery
        }

        if (
          providerExposure >
          0 &&
          !disputeRecord
            .disputeLedgerEntryId
        ) {
          const disputeEntry =
            new LedgerEntry({
              promoterId:
                order.promoterId,

              orderId:
                order._id,

              paymentId:
                payment._id,

              settlementId:
                null,

              eventId:
                order.eventId,

              type:
                "dispute",

              amount:
                -providerExposure,

              currency:
                order.currency,

              status:
                "available",

              descriptionCode:
                "payment_dispute",

              idempotencyKey:
                `dispute:${stripeDispute.id}:debit`,

              availableAt:
                new Date(),

              heldUntil:
                null,

              settledAt:
                null,

              reversedEntryId:
                null,

              stripeObjectId:
                stripeDispute.id,

              metadata: {
                stripeDisputeId:
                  stripeDispute.id,

                stripeChargeId,

                disputedAmount:
                  stripeDispute.amount,

                providerExposure,

                reason:
                  stripeDispute.reason,

                requiresRecovery,
              },
            })

          await disputeEntry.save({
            session:
              databaseSession,
          })

          disputeRecord.disputeLedgerEntryId =
            disputeEntry._id
        }

        if (
          disputeRecord.disputeFee >
          0 &&
          !disputeRecord
            .disputeFeeLedgerEntryId
        ) {
          const disputeFeeEntry =
            new LedgerEntry({
              promoterId:
                order.promoterId,

              orderId:
                order._id,

              paymentId:
                payment._id,

              settlementId:
                null,

              eventId:
                order.eventId,

              type:
                "dispute_fee",

              amount:
                -disputeRecord
                  .disputeFee,

              currency:
                order.currency,

              status:
                "available",

              descriptionCode:
                "payment_dispute_fee",

              idempotencyKey:
                `dispute:${stripeDispute.id}:fee`,

              availableAt:
                new Date(),

              heldUntil:
                null,

              settledAt:
                null,

              reversedEntryId:
                null,

              stripeObjectId:
                stripeDispute.id,

              metadata: {
                stripeDisputeId:
                  stripeDispute.id,

                stripeChargeId,

                disputeFee:
                  disputeRecord
                    .disputeFee,

                requiresRecovery:
                  disputeRecord
                    .requiresRecovery,
              },
            })

          await disputeFeeEntry.save({
            session:
              databaseSession,
          })

          disputeRecord.disputeFeeLedgerEntryId =
            disputeFeeEntry._id
        }

        const reinstatedPrincipal =
          Math.min(
            disputeRecord
              .providerExposure,
            disputeCredit,
          )

        const reinstatedFee =
          Math.min(
            disputeRecord.disputeFee,
            Math.max(
              0,
              disputeCredit -
              reinstatedPrincipal,
            ),
          )

        if (
          resolvedForPromoter &&
          reinstatedPrincipal >
          0 &&
          !disputeRecord
            .disputeWonLedgerEntryId
        ) {
          const wonEntry =
            new LedgerEntry({
              promoterId:
                order.promoterId,

              orderId:
                order._id,

              paymentId:
                payment._id,

              settlementId:
                null,

              eventId:
                order.eventId,

              type:
                "dispute_won",

              amount:
                reinstatedPrincipal,

              currency:
                order.currency,

              status:
                "available",

              descriptionCode:
                "payment_dispute_won",

              idempotencyKey:
                `dispute:${stripeDispute.id}:won`,

              availableAt:
                new Date(),

              heldUntil:
                null,

              settledAt:
                null,

              reversedEntryId:
                disputeRecord
                  .disputeLedgerEntryId,

              stripeObjectId:
                stripeDispute.id,

              metadata: {
                stripeDisputeId:
                  stripeDispute.id,

                reinstatedPrincipal,

                resolutionStatus:
                  status,
              },
            })

          await wonEntry.save({
            session:
              databaseSession,
          })

          disputeRecord.disputeWonLedgerEntryId =
            wonEntry._id
        }

        if (
          resolvedForPromoter &&
          reinstatedFee >
          0 &&
          !disputeRecord
            .disputeFeeWonLedgerEntryId
        ) {
          const feeWonEntry =
            new LedgerEntry({
              promoterId:
                order.promoterId,

              orderId:
                order._id,

              paymentId:
                payment._id,

              settlementId:
                null,

              eventId:
                order.eventId,

              type:
                "fee_refund",

              amount:
                reinstatedFee,

              currency:
                order.currency,

              status:
                "available",

              descriptionCode:
                "payment_dispute_fee_returned",

              idempotencyKey:
                `dispute:${stripeDispute.id}:fee-returned`,

              availableAt:
                new Date(),

              heldUntil:
                null,

              settledAt:
                null,

              reversedEntryId:
                disputeRecord
                  .disputeFeeLedgerEntryId,

              stripeObjectId:
                stripeDispute.id,

              metadata: {
                stripeDisputeId:
                  stripeDispute.id,

                reinstatedFee,

                resolutionStatus:
                  status,
              },
            })

          await feeWonEntry.save({
            session:
              databaseSession,
          })

          disputeRecord.disputeFeeWonLedgerEntryId =
            feeWonEntry._id
        }

        if (
          providerExposure >
          0 ||
          disputeFee >
          0
        ) {
          await EarlyPayoutRequest.updateMany(
            {
              promoterId:
                order.promoterId,

              currency:
                order.currency,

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
                  "balance_changed_after_dispute",
              },
            },

            {
              session:
                databaseSession,
            },
          )
        }

        if (
          resolvedForPromoter ||
          status === "lost"
        ) {
          disputeRecord.resolvedAt =
            new Date()
        }

        await disputeRecord.save({
          session:
            databaseSession,
        })

        const disputeIsOpen =
          OPEN_DISPUTE_STATUSES.has(
            status,
          )

        if (
          disputeIsOpen ||
          status === "lost"
        ) {
          payment.status =
            "disputed"

          payment.amountDisputed =
            stripeDispute.amount

          order.status =
            "disputed"

          order.disputedAmount =
            stripeDispute.amount

          await Ticket.updateMany(
            {
              orderId:
                order._id,

              status:
                "active",
            },

            {
              $set: {
                status:
                  "disputed",
              },
            },

            {
              session:
                databaseSession,
            },
          )
        }

        if (
          resolvedForPromoter
        ) {
          payment.amountDisputed =
            0

          payment.status =
            payment.amountRefunded >=
              payment.amountCaptured
              ? "refunded"
              : payment.amountRefunded >
                0
                ? "partially_refunded"
                : "succeeded"

          order.disputedAmount =
            0

          order.status =
            order.refundedAmount >=
              order.total
              ? "refunded"
              : order.refundedAmount >
                0
                ? "partially_refunded"
                : "paid"

          await Ticket.updateMany(
            {
              orderId:
                order._id,

              status:
                "disputed",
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

        await Promise.all([
          payment.save({
            session:
              databaseSession,
          }),

          order.save({
            session:
              databaseSession,
          }),
        ])
      },
    )
  } finally {
    await databaseSession.endSession()
  }

  await syncNotifications("stripe_dispute", stripeDispute.id)
  // The dispute may have cancelled an early payout request.
  await syncNotifications("early_payout", order.promoterId)
}