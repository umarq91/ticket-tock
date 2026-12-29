import mongoose, {
  Types,
} from "mongoose"

import {
  getPromoterFinancialBalance,
} from "@/lib/commerce/getPromoterFinancialBalances"
import {
  dbConnect,
} from "@/lib/dbConnect"
import EarlyPayoutRequest from "@/models/EarlyPayoutRequest"
import LedgerEntry from "@/models/LedgerEntry"
import { syncNotifications } from "@/lib/notifications/sync"
import type {
  CommerceCurrency,
} from "@/types/commerce"

interface RequestEarlyPayoutParams {
  promoterId: string
  currency:
    CommerceCurrency
}

export class EarlyPayoutError extends Error {
  code: string
  status: number

  constructor(
    code: string,
    status: number,
  ) {
    super(code)

    this.name =
      "EarlyPayoutError"
    this.code =
      code
    this.status =
      status
  }
}

export async function requestEarlyPayout({
  promoterId,
  currency,
}: RequestEarlyPayoutParams) {
  if (
    !Types.ObjectId.isValid(
      promoterId,
    )
  ) {
    throw new EarlyPayoutError(
      "invalid_promoter_id",
      400,
    )
  }

  await dbConnect()

  const existingRequest =
    await EarlyPayoutRequest.exists({
      promoterId,
      currency,
      status: {
        $in: [
          "requested",
          "approved",
          "processing",
        ],
      },
    })

  if (existingRequest) {
    throw new EarlyPayoutError(
      "early_payout_already_requested",
      409,
    )
  }

  const now =
    new Date()

  const [
    pendingEntries,
    financialBalance,
  ] = await Promise.all([
    LedgerEntry.find({
      promoterId:
        new Types.ObjectId(
          promoterId,
        ),
      currency,
      status:
        "pending",
      settlementId:
        null,
      availableAt: {
        $gt:
          now,
      },
      type: {
        $ne:
          "transfer",
      },
    })
      .select(
        "_id amount",
      )
      .sort({
        availableAt:
          1,
        createdAt:
          1,
      })
      .lean(),

    getPromoterFinancialBalance({
      promoterId,
      currency,
    }),
  ])

  if (
    pendingEntries.length ===
    0
  ) {
    throw new EarlyPayoutError(
      "no_pending_balance",
      409,
    )
  }

  const pendingAmount =
    pendingEntries.reduce(
      (
        total,
        entry,
      ) =>
        total +
        entry.amount,
      0,
    )

  const requestedAmount =
    Math.max(
      0,
      pendingAmount -
        financialBalance
          .recoveryBalance,
    )

  if (
    requestedAmount <=
    0
  ) {
    throw new EarlyPayoutError(
      "no_early_payout_available",
      409,
    )
  }

  const databaseSession =
    await mongoose.startSession()

  try {
    const result = await databaseSession.withTransaction(
      async () => {
        const request =
          new EarlyPayoutRequest({
            promoterId:
              new Types.ObjectId(
                promoterId,
              ),
            currency,
            ledgerEntryIds:
              pendingEntries.map(
                (entry) =>
                  entry._id,
              ),
            pendingAmount,
            recoveryOffset:
              financialBalance
                .recoveryBalance,
            requestedAmount,
            approvedTransferAmount:
              null,
            settlementId:
              null,
            status:
              "requested",
            requestedAt:
              new Date(),
            reviewedBy:
              null,
            reviewedAt:
              null,
            approvedAt:
              null,
            rejectedAt:
              null,
            completedAt:
              null,
            reviewNote:
              null,
            failureReason:
              null,
          })

        await request.save({
          session:
            databaseSession,
        })

        return {
          requestId:
            request._id.toString(),
          currency:
            request.currency,
          pendingAmount:
            request.pendingAmount,
          recoveryOffset:
            request.recoveryOffset,
          requestedAmount:
            request.requestedAmount,
          status:
            request.status,
        }
      },
    )

    await syncNotifications("early_payout", promoterId)

    return result
  } catch (error) {
    const databaseError =
      error as {
        code?: number
      }

    if (
      databaseError.code ===
      11000
    ) {
      throw new EarlyPayoutError(
        "early_payout_already_requested",
        409,
      )
    }

    throw error
  } finally {
    await databaseSession.endSession()
  }
}