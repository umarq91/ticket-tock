import mongoose, {
  Types,
} from "mongoose"
import type {
  NextRequest,
} from "next/server"
import {
  z,
} from "zod"

import {
  auth,
} from "@/auth"
import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
import {
  createSettlement,
} from "@/lib/commerce/createSettlement"
import {
  processSettlement,
} from "@/lib/commerce/processSettlement"
import {
  dbConnect,
} from "@/lib/dbConnect"
import EarlyPayoutRequest from "@/models/EarlyPayoutRequest"
import Settlement from "@/models/Settlement"
import LedgerEntry from "@/models/LedgerEntry"
import { syncNotifications } from "@/lib/notifications/sync"

interface RouteProps {
  params: Promise<{
    requestId: string
  }>
}

const reviewSchema =
  z.object({
    decision:
      z.enum([
        "approved",
        "rejected",
      ]),

    note:
      z.string()
        .trim()
        .max(1000)
        .optional(),
  })

export async function PATCH(
  request: NextRequest,
  {
    params,
  }: RouteProps,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return apiError(
      "authentication_required",
      401,
    )
  }

  if (
    session.user.role !==
    "admin"
  ) {
    return apiError(
      "access_denied",
      403,
    )
  }

  const {
    requestId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      requestId,
    )
  ) {
    return apiError(
      "invalid_request_id",
      400,
    )
  }

  let body: unknown

  try {
    body =
      await request.json()
  } catch {
    return apiError(
      "invalid_json",
      400,
    )
  }

  const validation =
    reviewSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return apiError(
      "validation_failed",
      422,
      validation.error.flatten(),
    )
  }

  await dbConnect()

  let payoutRequest =
    await EarlyPayoutRequest.findById(
      requestId,
    )

  if (!payoutRequest) {
    return apiError(
      "early_payout_not_found",
      404,
    )
  }

  if (
    validation.data
      .decision ===
    "rejected"
  ) {
    if (
      payoutRequest.status !==
      "requested"
    ) {
      return apiError(
        "early_payout_not_reviewable",
        409,
      )
    }

    const reviewedAt =
      new Date()

    payoutRequest.status =
      "rejected"
    payoutRequest.reviewedBy =
      new Types.ObjectId(
        session.user.id,
      )
    payoutRequest.reviewedAt =
      reviewedAt
    payoutRequest.rejectedAt =
      reviewedAt
    payoutRequest.reviewNote =
      validation.data.note ??
      null
    payoutRequest.failureReason =
      null

    await payoutRequest.save()
    await syncNotifications("early_payout", payoutRequest.promoterId)

    return apiSuccess({
      requestId:
        payoutRequest._id.toString(),
      status:
        payoutRequest.status,
    })
  }

  if (
    payoutRequest.status ===
    "transferred"
  ) {
    return apiSuccess({
      requestId:
        payoutRequest._id.toString(),
      status:
        payoutRequest.status,
      settlementId:
        payoutRequest.settlementId
          ?.toString() ??
        null,
      transferAmount:
        payoutRequest
          .approvedTransferAmount,
    })
  }

  if (
    ![
      "requested",
      "processing",
    ].includes(
      payoutRequest.status,
    )
  ) {
    return apiError(
      "early_payout_not_reviewable",
      409,
    )
  }

  const reviewedAt =
    new Date()

  if (
    payoutRequest.status ===
    "requested"
  ) {
    payoutRequest.status =
      "processing"
    payoutRequest.reviewedBy =
      new Types.ObjectId(
        session.user.id,
      )
    payoutRequest.reviewedAt =
      reviewedAt
    payoutRequest.approvedAt =
      reviewedAt
    payoutRequest.reviewNote =
      validation.data.note ??
      null
    payoutRequest.failureReason =
      null

    await payoutRequest.save()
  }

  // Closes the review for the other admins before the slow part.
  await syncNotifications("early_payout", payoutRequest.promoterId)

  try {
    let settlement =
      payoutRequest.settlementId
        ? await Settlement.findById(
          payoutRequest.settlementId,
        )
        : await Settlement.findOne({
          promoterId:
            payoutRequest.promoterId,
          currency:
            payoutRequest.currency,
          ledgerEntryIds: {
            $in:
              payoutRequest
                .ledgerEntryIds,
          },
          status: {
            $in: [
              "pending",
              "processing",
              "failed",
              "transferred",
            ],
          },
        }).sort({
          createdAt:
            -1,
        })

    if (!settlement) {
      const createdSettlement =
        await createSettlement({
          promoterId:
            payoutRequest
              .promoterId
              .toString(),
          currency:
            payoutRequest.currency,
          includePendingLedgerEntryIds:
            payoutRequest
              .ledgerEntryIds
              .map(
                (entryId) =>
                  entryId.toString(),
              ),
        })

      if (!createdSettlement) {
        payoutRequest.status =
          "failed"
        payoutRequest.failureReason =
          "no_positive_balance_at_approval"

        await payoutRequest.save()
        await syncNotifications("early_payout", payoutRequest.promoterId)

        return apiError(
          "no_early_payout_available",
          409,
        )
      }

      settlement =
        await Settlement.findById(
          createdSettlement
            .settlementId,
        )

      if (!settlement) {
        throw new Error(
          "early_payout_settlement_not_found",
        )
      }

      payoutRequest.settlementId =
        settlement._id
      payoutRequest.approvedTransferAmount =
        settlement.transferAmount
      payoutRequest.failureReason =
        null

      await payoutRequest.save()
    }

    if (
      !payoutRequest.settlementId
    ) {
      payoutRequest.settlementId =
        settlement._id

      payoutRequest.approvedTransferAmount =
        settlement.transferAmount

      await payoutRequest.save()
    }

    const transfer =
      await processSettlement(
        settlement._id.toString(),
      )

    payoutRequest =
      await EarlyPayoutRequest.findById(
        requestId,
      )

    if (!payoutRequest) {
      throw new Error(
        "early_payout_request_missing_after_transfer",
      )
    }

    // Global Payouts bank payouts take a while: keep the request
    // "processing" until Stripe reports the money posted (the settlement
    // worker then marks it transferred).
    const stillPaying =
      transfer.status !==
      "transferred"

    payoutRequest.status =
      stillPaying
        ? "processing"
        : "transferred"
    payoutRequest.settlementId =
      settlement._id
    payoutRequest.approvedTransferAmount =
      settlement.transferAmount
    payoutRequest.completedAt =
      stillPaying
        ? null
        : new Date()
    payoutRequest.failureReason =
      transfer.status === "failed"
        ? "payout_failed_will_retry"
        : null

    await payoutRequest.save()

    return apiSuccess({
      requestId:
        payoutRequest._id.toString(),
      status:
        payoutRequest.status,
      settlementId:
        settlement._id.toString(),
      transferId:
        transfer.transferId,
      transferAmount:
        settlement.transferAmount,
      currency:
        settlement.currency,
    })
  } catch (error) {
    console.error(
      "Early payout approval failed:",
      error,
    )

    const errorCode =
      error instanceof Error
        ? error.message
        : "early_payout_transfer_failed"

    if (
      errorCode ===
      "settlement_balance_changed_recreate_required"
    ) {
      const databaseSession =
        await mongoose.startSession()

      try {
        await databaseSession.withTransaction(
          async () => {
            const staleRequest =
              await EarlyPayoutRequest.findById(
                requestId,
              ).session(
                databaseSession,
              )

            if (!staleRequest) {
              return
            }

            const staleSettlement =
              staleRequest.settlementId
                ? await Settlement.findById(
                  staleRequest.settlementId,
                ).session(
                  databaseSession,
                )
                : null

            if (
              staleSettlement &&
              (
                staleSettlement.status ===
                "draft" ||
                staleSettlement.status ===
                "pending"
              )
            ) {
              const now =
                new Date()

              await Settlement.updateOne(
                {
                  _id:
                    staleSettlement._id,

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
                      "balance_changed",

                    failureMessage:
                      "The promoter balance changed before transfer.",
                  },
                },

                {
                  session:
                    databaseSession,
                },
              )

              await LedgerEntry.updateMany(
                {
                  settlementId:
                    staleSettlement._id,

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
                  settlementId:
                    staleSettlement._id,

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

            staleRequest.status =
              "cancelled"

            staleRequest.completedAt =
              new Date()

            staleRequest.failureReason =
              "balance_changed_after_request"

            await staleRequest.save({
              session:
                databaseSession,
            })
          },
        )
      } finally {
        await databaseSession.endSession()
      }

      await syncNotifications("early_payout", payoutRequest?.promoterId)

      return apiError(
        "early_payout_balance_changed",
        409,
      )
    }

    await EarlyPayoutRequest.updateOne(
      {
        _id:
          requestId,

        status:
          "processing",
      },

      {
        $set: {
          failureReason:
            errorCode,
        },
      },
    )

    await syncNotifications("early_payout", payoutRequest?.promoterId)

    return apiError(
      "early_payout_transfer_failed",
      502,
    )
  }
}