import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  createSettlement,
} from "@/lib/commerce/createSettlement"
import {
  processSettlement,
} from "@/lib/commerce/processSettlement"
import LedgerEntry from "@/models/LedgerEntry"
import PromoterAccount from "@/models/PromoterAccount"
import Settlement from "@/models/Settlement"
import type {
  CommerceCurrency,
} from "@/types/commerce"

const PROCESSING_STALE_MS =
  10 * 60 * 1000

const FAILED_RETRY_DELAY_MS =
  15 * 60 * 1000

const MAX_SETTLEMENTS_PER_RUN =
  100

interface WorkerResult {
  processed: number
  created: number
  transferred: number
  failed: number
}

export async function runSettlementWorker(): Promise<WorkerResult> {
  await dbConnect()

  const now =
    new Date()

  const staleProcessingBefore =
    new Date(
      now.getTime() -
      PROCESSING_STALE_MS,
    )

  const failedRetryBefore =
    new Date(
      now.getTime() -
      FAILED_RETRY_DELAY_MS,
    )

  const result: WorkerResult = {
    processed: 0,
    created: 0,
    transferred: 0,
    failed: 0,
  }

  const existingSettlements =
    await Settlement.find({
      eligibleAt: {
        $lte: now,
      },

      $or: [
        {
          status:
            "pending",
        },
        {
          status:
            "failed",

          updatedAt: {
            $lte:
              failedRetryBefore,
          },
        },
        {
          status:
            "processing",

          processingStartedAt: {
            $lte:
              staleProcessingBefore,
          },
        },
        {
          status:
            "processing",

          processingStartedAt:
            null,
        },

        // Global Payouts settlements stay "processing" until Stripe posts
        // the bank payout; check them on every run.
        {
          status:
            "processing",

          payoutRoute:
            "global_payouts",
        },
      ],
    })
      .select("_id")
      .sort({
        eligibleAt: 1,
        createdAt: 1,
      })
      .limit(
        MAX_SETTLEMENTS_PER_RUN,
      )
      .lean()

  for (
    const settlement of
    existingSettlements
  ) {
    result.processed +=
      1

    try {
      await processSettlement(
        settlement._id.toString(),
      )

      result.transferred +=
        1
    } catch (error) {
      console.error(
        `Settlement ${settlement._id.toString()} failed:`,
        error,
      )

      result.failed +=
        1
    }
  }

  const promoterAccounts =
    await PromoterAccount.find({
      detailsSubmitted:
        true,

      $or: [
        {
          transfersEnabled:
            true,
        },
        {
          payoutRoute:
            "global_payouts",

          payoutsEnabled:
            true,

          payoutMethodId: {
            $ne: null,
          },
        },
      ],
    })
      .select(
        "promoterId",
      )
      .lean()

  for (
    const promoterAccount of
    promoterAccounts
  ) {
    const currencies =
      await LedgerEntry.distinct(
        "currency",
        {
          promoterId:
            promoterAccount.promoterId,

          settlementId:
            null,

          status: {
            $in: [
              "pending",
              "available",
            ],
          },
        },
      ) as CommerceCurrency[]

    for (
      const currency of
      currencies
    ) {
      try {
        const created =
          await createSettlement({
            promoterId:
              promoterAccount
                .promoterId
                .toString(),

            currency,
          })

        if (!created) {
          continue
        }

        result.created +=
          1

        result.processed +=
          1

        await processSettlement(
          created.settlementId,
        )

        result.transferred +=
          1
      } catch (error) {
        console.error(
          "Settlement worker item failed:",
          error,
        )

        result.failed +=
          1
      }
    }
  }

  return result
}