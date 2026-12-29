import {
  randomBytes,
} from "crypto"
import mongoose, {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import LedgerEntry, {
  type ILedgerEntry,
} from "@/models/LedgerEntry"
import PromoterAccount from "@/models/PromoterAccount"
import Settlement from "@/models/Settlement"
import type {
  CommerceCurrency,
} from "@/types/commerce"
import BalanceRepayment from "@/models/BalanceRepayment"

interface CreateSettlementParams {
  promoterId: string
  currency: CommerceCurrency

  includePendingLedgerEntryIds?:
  string[]
}

function createSettlementNumber() {
  const date =
    new Date()
      .toISOString()
      .slice(0, 10)
      .replaceAll(
        "-",
        "",
      )

  const suffix =
    randomBytes(5)
      .toString("hex")
      .toUpperCase()

  return `SET-${date}-${suffix}`
}

function sumEntries(
  entries: ILedgerEntry[],
  predicate: (
    entry: ILedgerEntry,
  ) => boolean,
) {
  return entries
    .filter(predicate)
    .reduce(
      (
        total,
        entry,
      ) =>
        total +
        entry.amount,
      0,
    )
}

export async function createSettlement({
  promoterId,
  currency,
  includePendingLedgerEntryIds = [],
}: CreateSettlementParams) {
  if (
    !Types.ObjectId.isValid(
      promoterId,
    )
  ) {
    throw new Error(
      "invalid_promoter_id",
    )
  }

  if (
    includePendingLedgerEntryIds.some(
      (entryId) =>
        !Types.ObjectId.isValid(
          entryId,
        ),
    )
  ) {
    throw new Error(
      "invalid_ledger_entry_id",
    )
  }

  const includedEntryIds =
    includePendingLedgerEntryIds.map(
      (entryId) =>
        new Types.ObjectId(
          entryId,
        ),
    )

  const isEarlyPayout =
    includedEntryIds.length >
    0

  await dbConnect()

  const promoterAccount =
    await PromoterAccount.findOne({
      promoterId,
    }).lean()

  if (!promoterAccount) {
    throw new Error(
      "promoter_account_not_found",
    )
  }

  const activeRepayment =
    await BalanceRepayment.exists({
      promoterId,
      currency,
      status:
        "checkout_created",
      expiresAt: {
        $gt:
          new Date(),
      },
    })

  if (activeRepayment) {
    throw new Error(
      "balance_repayment_in_progress",
    )
  }

  const isGlobalPayouts =
    promoterAccount.payoutRoute ===
    "global_payouts"

  // Accounts from the closed bank-transfer payouts have no Stripe account.
  const isClosedRoute =
    promoterAccount.payoutRoute ===
    "manual_bank"

  if (
    !promoterAccount
      .detailsSubmitted ||
    (
      isClosedRoute ||
      (
        isGlobalPayouts
          ? !promoterAccount
            .payoutsEnabled ||
          !promoterAccount
            .payoutMethodId
          : !promoterAccount
            .transfersEnabled
      )
    )
  ) {
    throw new Error(
      "promoter_transfers_not_enabled",
    )
  }

  const now =
    new Date()

  const databaseSession =
    await mongoose.startSession()

  try {
    return await databaseSession.withTransaction(
      async () => {

        await LedgerEntry.updateMany(
          {
            promoterId,

            currency,

            settlementId:
              null,

            status:
              "pending",

            availableAt: {
              $ne: null,
              $lte: now,
            },
          },

          {
            $set: {
              status:
                "available",
            },
          },

          {
            session:
              databaseSession,
          },
        )

        if (isEarlyPayout) {
          const matchingIncludedEntries =
            await LedgerEntry.countDocuments({
              _id: {
                $in:
                  includedEntryIds,
              },
              promoterId,
              currency,
              settlementId:
                null,
              status: {
                $in: [
                  "pending",
                  "available",
                ],
              },
            }).session(
              databaseSession,
            )

          if (
            matchingIncludedEntries !==
            includedEntryIds.length
          ) {
            throw new Error(
              "early_payout_ledger_entries_changed",
            )
          }
        }

        const entries =
          isEarlyPayout
            ? await LedgerEntry.find({
              promoterId:
                new Types.ObjectId(
                  promoterId,
                ),
              currency,
              settlementId:
                null,
              type: {
                $nin: [
                  "transfer",
                ],
              },
              $or: [
                {
                  status:
                    "available",
                },
                {
                  _id: {
                    $in:
                      includedEntryIds,
                  },
                  status:
                    "pending",
                },
              ],
            })
              .sort({
                availableAt:
                  1,
                createdAt:
                  1,
              })
              .session(
                databaseSession,
              )
            : await LedgerEntry.find({
              promoterId:
                new Types.ObjectId(
                  promoterId,
                ),
              currency,
              settlementId:
                null,
              status:
                "available",
              type: {
                $nin: [
                  "transfer",
                ],
              },
            })
              .sort({
                availableAt:
                  1,
                createdAt:
                  1,
              })
              .session(
                databaseSession,
              )

        if (
          entries.length ===
          0
        ) {
          return null
        }

        const transferAmount =
          entries.reduce(
            (
              total,
              entry,
            ) =>
              total +
              entry.amount,
            0,
          )

        if (
          transferAmount <=
          0
        ) {
          return null
        }

        const latestAvailableAt =
          entries.reduce<
            Date | null
          >(
            (
              latest,
              entry,
            ) => {
              if (
                !entry.availableAt
              ) {
                return latest
              }

              if (
                !latest ||
                entry.availableAt >
                latest
              ) {
                return entry.availableAt
              }

              return latest
            },
            null,
          )

        const eligibleAt =
          isEarlyPayout
            ? now
            : latestAvailableAt ??
            now

        const grossSales =
          sumEntries(
            entries,
            (entry) =>
              entry.type ===
              "ticket_sale",
          )

        const platformCommission =
          Math.max(
            0,
            -sumEntries(
              entries,
              (entry) =>
                entry.type ===
                "platform_commission" ||
                entry.type ===
                "commission_refund",
            ),
          )

        const processingFees =
          Math.max(
            0,
            -sumEntries(
              entries,
              (entry) =>
                entry.type ===
                "processing_fee" ||
                entry.type ===
                "fee_refund",
            ),
          )

        const taxTotal =
          Math.max(
            0,
            -sumEntries(
              entries,
              (entry) =>
                entry.type ===
                "tax",
            ),
          )

        const refundTotal =
          Math.abs(
            sumEntries(
              entries,
              (entry) =>
                entry.type ===
                "refund",
            ),
          )

        const disputeTotal =
          Math.abs(
            sumEntries(
              entries,
              (entry) =>
                entry.type ===
                "dispute" ||
                entry.type ===
                "dispute_fee",
            ),
          )

        const classifiedTypes =
          new Set([
            "ticket_sale",
            "platform_commission",
            "commission_refund",
            "processing_fee",
            "fee_refund",
            "tax",
            "refund",
            "dispute",
            "dispute_fee",
          ])

        const adjustmentTotal =
          entries.reduce(
            (
              total,
              entry,
            ) =>
              classifiedTypes.has(
                entry.type,
              )
                ? total
                : total +
                entry.amount,
            0,
          )

        const settlementNumber =
          createSettlementNumber()

        const settlement =
          new Settlement({
            settlementNumber,

            promoterId:
              new Types.ObjectId(
                promoterId,
              ),

            ledgerEntryIds:
              entries.map(
                (entry) =>
                  entry._id,
              ),

            currency,

            grossSales:
              Math.max(
                0,
                grossSales,
              ),

            platformCommission,

            processingFees,

            taxTotal,

            refundTotal,

            disputeTotal,

            adjustmentTotal,

            transferAmount,

            status:
              "pending",

            eligibleAt,

            stripeConnectedAccountId:
              promoterAccount
                .stripeConnectedAccountId,

            stripeTransferId:
              null,

            stripeTransferReversalIds:
              [],

            payoutRoute:
              isGlobalPayouts
                ? "global_payouts"
                : "connect",

            outboundPaymentId:
              null,

            outboundPaymentIds:
              [],

            idempotencyKey:
              `settlement:${settlementNumber}`,

            failureCode:
              null,

            failureMessage:
              null,

            processingStartedAt:
              null,

            transferredAt:
              null,

            reversedAt:
              null,
          })

        await settlement.save({
          session:
            databaseSession,
        })

        const entryIds =
          entries.map(
            (entry) =>
              entry._id,
          )

        const claimableStatuses:
          (
            | "available"
            | "pending"
          )[] =
          isEarlyPayout
            ? [
              "available",
              "pending",
            ]
            : [
              "available",
            ]

        const updateResult =
          await LedgerEntry.updateMany(
            {
              _id: {
                $in:
                  entryIds,
              },

              settlementId:
                null,

              status: {
                $in:
                  claimableStatuses,
              },
            },

            {
              $set: {
                settlementId:
                  settlement._id,

                status:
                  "held",
              },
            },

            {
              session:
                databaseSession,
            },
          )

        if (
          updateResult.modifiedCount !==
          entries.length
        ) {
          throw new Error(
            "settlement_ledger_conflict",
          )
        }

        return {
          settlementId:
            settlement._id.toString(),

          settlementNumber:
            settlement.settlementNumber,

          transferAmount:
            settlement.transferAmount,

          currency:
            settlement.currency,
        }
      },
    )
  } finally {
    await databaseSession.endSession()
  }
}