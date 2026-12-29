import mongoose, {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  stripe,
} from "@/lib/stripe"
import EarlyPayoutRequest from "@/models/EarlyPayoutRequest"
import LedgerEntry from "@/models/LedgerEntry"
import PromoterAccount from "@/models/PromoterAccount"
import {
  createSettlementOutboundPayment,
  getOutboundPaymentState,
} from "./globalPayouts"
import Settlement from "@/models/Settlement"
import { syncNotifications } from "@/lib/notifications/sync"

export async function processSettlement(
  settlementId: string,
) {
  try {
    return await sendSettlement(settlementId)
  } finally {
    // Sent, still on its way, or failed: read back from the settlement.
    await syncNotifications("settlement", settlementId)
  }
}

async function sendSettlement(
  settlementId: string,
) {
  if (
    !Types.ObjectId.isValid(
      settlementId,
    )
  ) {
    throw new Error(
      "invalid_settlement_id",
    )
  }

  await dbConnect()

  let settlement =
    await Settlement.findById(
      settlementId,
    )

  if (!settlement) {
    throw new Error(
      "settlement_not_found",
    )
  }

  if (
    settlement.status ===
    "transferred"
  ) {
    return {
      settlementId:
        settlement._id.toString(),

      transferId:
        settlement.stripeTransferId,

      status:
        settlement.status,
    }
  }

  // From the closed bank-transfer payouts: never sent through Stripe.
  if (
    settlement.status ===
    "awaiting_manual"
  ) {
    return {
      settlementId:
        settlement._id.toString(),

      transferId:
        null,

      status:
        settlement.status,
    }
  }

  if (
    settlement.payoutRoute ===
    "manual_bank"
  ) {
    throw new Error(
      "payout_route_closed",
    )
  }

  // Global Payouts: a bank payout is already on its way. Check it with
  // Stripe instead of sending anything new.
  if (
    settlement.payoutRoute ===
      "global_payouts" &&
    settlement.outboundPaymentId
  ) {
    return checkGlobalPayoutSettlement(
      settlement._id.toString(),
      settlement.outboundPaymentId,
    )
  }

  if (
    ![
      "pending",
      "processing",
      "failed",
    ].includes(
      settlement.status,
    )
  ) {
    throw new Error(
      "settlement_not_processable",
    )
  }

  if (
    settlement.transferAmount <=
    0
  ) {
    throw new Error(
      "settlement_has_no_positive_balance",
    )
  }

  if (
    settlement.eligibleAt >
    new Date()
  ) {
    throw new Error(
      "settlement_not_yet_eligible",
    )
  }

  const ledgerEntries =
    await LedgerEntry.find({
      _id: {
        $in:
          settlement
            .ledgerEntryIds,
      },

      settlementId:
        settlement._id,

      promoterId:
        settlement.promoterId,

      currency:
        settlement.currency,

      status:
        "held",
    })
      .select(
        "_id amount",
      )
      .lean()

  if (
    ledgerEntries.length !==
    settlement
      .ledgerEntryIds
      .length
  ) {
    throw new Error(
      "settlement_ledger_entries_invalid",
    )
  }

  const calculatedTransferAmount =
    ledgerEntries.reduce(
      (
        total,
        entry,
      ) =>
        total +
        entry.amount,
      0,
    )

  if (
    calculatedTransferAmount !==
    settlement.transferAmount
  ) {
    throw new Error(
      "settlement_amount_mismatch",
    )
  }

  const newerNegativeEntries =
    await LedgerEntry.find({
      promoterId:
        settlement.promoterId,

      currency:
        settlement.currency,

      settlementId:
        null,

      status:
        "available",

      amount: {
        $lt: 0,
      },
    })
      .select(
        "amount",
      )
      .lean()

  const newerNegativeBalance =
    Math.abs(
      newerNegativeEntries.reduce(
        (
          total,
          entry,
        ) =>
          total +
          entry.amount,
        0,
      ),
    )

  if (
    newerNegativeBalance >
    0
  ) {
    throw new Error(
      "settlement_balance_changed_recreate_required",
    )
  }

  if (
    settlement.status !==
    "processing"
  ) {
    const claimedSettlement =
      await Settlement.findOneAndUpdate(
        {
          _id:
            settlement._id,
          status:
            settlement.status,
        },
        {
          $set: {
            status:
              "processing",
            processingStartedAt:
              new Date(),
            failureCode:
              null,
            failureMessage:
              null,
          },
        },
        {
          new: true,
        },
      )

    if (!claimedSettlement) {
      const latestSettlement =
        await Settlement.findById(
          settlement._id,
        )

      if (
        latestSettlement?.status ===
        "transferred"
      ) {
        return {
          settlementId:
            latestSettlement._id.toString(),
          transferId:
            latestSettlement.stripeTransferId,
          status:
            latestSettlement.status,
        }
      }

      throw new Error(
        "settlement_processing_conflict",
      )
    }

    settlement =
      claimedSettlement
  }

  if (
    settlement.payoutRoute ===
    "global_payouts"
  ) {
    return sendGlobalPayoutSettlement(
      settlement._id.toString(),
    )
  }

  try {
    const transfer =
      await stripe.transfers.create(
        {
          amount:
            settlement.transferAmount,

          currency:
            settlement.currency.toLowerCase(),

          destination:
            settlement
              .stripeConnectedAccountId,

          transfer_group:
            settlement.settlementNumber,

          description:
            `Ticket-Tock settlement ${settlement.settlementNumber}`,

          metadata: {
            settlementId:
              settlement._id.toString(),

            settlementNumber:
              settlement.settlementNumber,

            promoterId:
              settlement.promoterId.toString(),
          },
        },
        {
          idempotencyKey:
            settlement.idempotencyKey,
        },
      )

    const databaseSession =
      await mongoose.startSession()

    try {
      await databaseSession.withTransaction(
        async () => {
          settlement =
            await Settlement.findById(
              settlementId,
            ).session(
              databaseSession,
            )

          if (!settlement) {
            throw new Error(
              "settlement_not_found_after_transfer",
            )
          }

          if (
            settlement.status ===
            "transferred"
          ) {
            return
          }

          const transferredAt =
            new Date()

          const entryUpdate =
            await LedgerEntry.updateMany(
              {
                _id: {
                  $in:
                    settlement
                      .ledgerEntryIds,
                },

                settlementId:
                  settlement._id,

                status:
                  "held",
              },

              {
                $set: {
                  status:
                    "settled",

                  settledAt:
                    transferredAt,
                },
              },

              {
                session:
                  databaseSession,
              },
            )

          if (
            entryUpdate.modifiedCount !==
            settlement
              .ledgerEntryIds
              .length
          ) {
            throw new Error(
              "settlement_completion_ledger_conflict",
            )
          }

          settlement.status =
            "transferred"

          settlement.stripeTransferId =
            transfer.id

          settlement.transferredAt =
            transferredAt

          settlement.failureCode =
            null

          settlement.failureMessage =
            null

          await settlement.save({
            session:
              databaseSession,
          })
        },
      )
    } finally {
      await databaseSession.endSession()
    }

    return {
      settlementId,

      transferId:
        transfer.id,

      status:
        "transferred" as const,

      amount:
        transfer.amount,

      currency:
        transfer.currency.toUpperCase(),
    }
  } catch (error) {
    console.error(
      "Settlement transfer failed:",
      error,
    )

    await Settlement.updateOne(
      {
        _id:
          settlementId,

        status: {
          $ne:
            "transferred",
        },
      },

      {
        $set: {
          status:
            "failed",

          failureCode:
            error instanceof Error
              ? error.name
              : "unknown_error",

          failureMessage:
            error instanceof Error
              ? error.message
              : "Unknown settlement error",
        },
      },
    )
    throw error
  }
}
// --- Global Payouts (Mexico, Peru, …) ----------------------------------
//
// Instead of a Connect transfer, the producer's share is sent to their bank
// with a Stripe OutboundPayment. The settlement stays "processing" until
// Stripe reports the payout as posted (checked on every worker run), and
// only then are the ledger entries marked settled.
//
// Never pays twice: a new OutboundPayment is only created when the
// settlement has none in flight, and each attempt uses its own idempotency
// key, so retrying the same attempt returns the same payment.

async function sendGlobalPayoutSettlement(
  settlementId: string,
) {
  const settlement =
    await Settlement.findById(
      settlementId,
    )

  if (!settlement) {
    throw new Error(
      "settlement_not_found",
    )
  }

  if (settlement.outboundPaymentId) {
    return checkGlobalPayoutSettlement(
      settlementId,
      settlement.outboundPaymentId,
    )
  }

  try {
    const promoterAccount =
      await PromoterAccount.findOne({
        stripeConnectedAccountId:
          settlement
            .stripeConnectedAccountId,
      })
        .select(
          "payoutsEnabled payoutMethodId payoutRoute",
        )
        .lean()

    if (
      !promoterAccount ||
      promoterAccount.payoutRoute !==
        "global_payouts" ||
      !promoterAccount.payoutsEnabled ||
      !promoterAccount.payoutMethodId
    ) {
      throw new Error(
        "promoter_payouts_not_enabled",
      )
    }

    const attempt =
      settlement
        .outboundPaymentIds
        .length + 1

    const payment =
      await createSettlementOutboundPayment({
        settlementId,
        settlementNumber:
          settlement.settlementNumber,
        promoterId:
          settlement.promoterId.toString(),
        recipientAccountId:
          settlement
            .stripeConnectedAccountId,
        payoutMethodId:
          promoterAccount.payoutMethodId,
        amount:
          settlement.transferAmount,
        currency:
          settlement.currency,
        idempotencyKey:
          `${settlement.idempotencyKey}:outbound:${attempt}`,
      })

    await Settlement.updateOne(
      {
        _id:
          settlement._id,
        outboundPaymentId:
          null,
      },
      {
        $set: {
          status:
            "processing",
          outboundPaymentId:
            payment.id,
          failureCode:
            null,
          failureMessage:
            null,
        },
        $addToSet: {
          outboundPaymentIds:
            payment.id,
        },
      },
    )

    if (payment.state === "posted") {
      return completeGlobalPayoutSettlement(
        settlementId,
        payment.id,
      )
    }

    return {
      settlementId,
      transferId:
        payment.id,
      status:
        "processing" as const,
    }
  } catch (error) {
    console.error(
      "Global Payouts settlement failed:",
      error,
    )

    await Settlement.updateOne(
      {
        _id:
          settlementId,
        status: {
          $ne:
            "transferred",
        },
        outboundPaymentId:
          null,
      },
      {
        $set: {
          status:
            "failed",
          failureCode:
            error instanceof Error
              ? error.name
              : "unknown_error",
          failureMessage:
            error instanceof Error
              ? error.message
              : "Unknown settlement error",
        },
      },
    )

    throw error
  }
}

async function checkGlobalPayoutSettlement(
  settlementId: string,
  outboundPaymentId: string,
) {
  const {
    state,
    failureReason,
  } =
    await getOutboundPaymentState(
      outboundPaymentId,
    )

  if (state === "posted") {
    return completeGlobalPayoutSettlement(
      settlementId,
      outboundPaymentId,
    )
  }

  if (
    state === "failed" ||
    state === "returned" ||
    state === "canceled"
  ) {
    // Stripe returns the money to the financial account. Clear the
    // in-flight payment so a later run can try again (with a new
    // attempt key) once the cause is fixed.
    await Settlement.updateOne(
      {
        _id:
          settlementId,
        outboundPaymentId,
        status: {
          $ne:
            "transferred",
        },
      },
      {
        $set: {
          status:
            "failed",
          outboundPaymentId:
            null,
          failureCode:
            `outbound_payment_${state}`,
          failureMessage:
            failureReason ??
            state,
        },
      },
    )

    // Keep the early payout request open: the settlement is retried later.
    await EarlyPayoutRequest.updateMany(
      {
        settlementId,
        status:
          "processing",
      },
      {
        $set: {
          failureReason:
            `outbound_payment_${state}`,
        },
      },
    )

    return {
      settlementId,
      transferId:
        null,
      status:
        "failed" as const,
    }
  }

  return {
    settlementId,
    transferId:
      outboundPaymentId,
    status:
      "processing" as const,
  }
}

async function completeGlobalPayoutSettlement(
  settlementId: string,
  outboundPaymentId: string,
) {
  const databaseSession =
    await mongoose.startSession()

  try {
    await databaseSession.withTransaction(
      async () => {
        const settlement =
          await Settlement.findById(
            settlementId,
          ).session(
            databaseSession,
          )

        if (!settlement) {
          throw new Error(
            "settlement_not_found_after_outbound_payment",
          )
        }

        if (
          settlement.status ===
          "transferred"
        ) {
          return
        }

        const transferredAt =
          new Date()

        const entryUpdate =
          await LedgerEntry.updateMany(
            {
              _id: {
                $in:
                  settlement
                    .ledgerEntryIds,
              },
              settlementId:
                settlement._id,
              status:
                "held",
            },
            {
              $set: {
                status:
                  "settled",
                settledAt:
                  transferredAt,
              },
            },
            {
              session:
                databaseSession,
            },
          )

        if (
          entryUpdate.modifiedCount !==
          settlement
            .ledgerEntryIds
            .length
        ) {
          throw new Error(
            "settlement_completion_ledger_conflict",
          )
        }

        settlement.status =
          "transferred"
        settlement.stripeTransferId =
          outboundPaymentId
        settlement.outboundPaymentId =
          outboundPaymentId
        settlement.transferredAt =
          transferredAt
        settlement.failureCode =
          null
        settlement.failureMessage =
          null

        await settlement.save({
          session:
            databaseSession,
        })

        // An early payout paid through Global Payouts waits in
        // "processing" until now.
        await EarlyPayoutRequest.updateMany(
          {
            settlementId:
              settlement._id,
            status: {
              $in: [
                "processing",
                "failed",
              ],
            },
          },
          {
            $set: {
              status:
                "transferred",
              completedAt:
                transferredAt,
              failureReason:
                null,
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

  return {
    settlementId,
    transferId:
      outboundPaymentId,
    status:
      "transferred" as const,
  }
}
