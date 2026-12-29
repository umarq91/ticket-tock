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
  dbConnect,
} from "@/lib/dbConnect"

import EarlyPayoutRequest from "@/models/EarlyPayoutRequest"
import LedgerEntry from "@/models/LedgerEntry"
import User from "@/models/User"
import { syncNotifications } from "@/lib/notifications/sync"

import {
  COMMERCE_CURRENCIES,
} from "@/types/commerce"

interface RouteProps {
  params: Promise<{
    userId: string
  }>
}

const adjustmentSchema =
  z.object({
    currency:
      z.enum(
        COMMERCE_CURRENCIES,
      ),

    direction:
      z.enum([
        "credit",
        "debit",
      ]),

    amount:
      z.number()
        .int()
        .min(1)
        .max(
          Number.MAX_SAFE_INTEGER,
        ),

    reason:
      z.string()
        .trim()
        .min(5)
        .max(1000),

    idempotencyKey:
      z.string()
        .trim()
        .min(16)
        .max(200),
  })

export async function POST(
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
    userId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      userId,
    )
  ) {
    return apiError(
      "invalid_user_id",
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
    adjustmentSchema.safeParse(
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

  const promoter =
    await User.findOne({
      _id:
        new Types.ObjectId(
          userId,
        ),

      role:
        "promoter",
    })
      .select(
        "_id",
      )
      .lean()

  if (!promoter) {
    return apiError(
      "promoter_not_found",
      404,
    )
  }

  const {
    currency,
    direction,
    amount,
    reason,
    idempotencyKey,
  } = validation.data

  const ledgerIdempotencyKey =
    `manual-adjustment:${idempotencyKey}`

  const existingEntry =
    await LedgerEntry.findOne({
      idempotencyKey:
        ledgerIdempotencyKey,
    })
      .select(
        "_id promoterId amount currency descriptionCode",
      )
      .lean()

  if (existingEntry) {
    if (
      existingEntry
        .promoterId
        .toString() !==
        promoter._id.toString()
    ) {
      return apiError(
        "idempotency_key_conflict",
        409,
      )
    }

    return apiSuccess({
      adjustment: {
        id:
          existingEntry
            ._id.toString(),

        amount:
          existingEntry.amount,

        currency:
          existingEntry.currency,

        direction:
          existingEntry.amount >=
            0
            ? "credit"
            : "debit",
      },

      duplicate:
        true,
    })
  }

  const signedAmount =
    direction === "credit"
      ? amount
      : -amount

  const databaseSession =
    await mongoose.startSession()

  try {
    let adjustmentId:
      string | null = null

    await databaseSession.withTransaction(
      async () => {
        const adjustment =
          new LedgerEntry({
            promoterId:
              promoter._id,

            orderId:
              null,

            paymentId:
              null,

            settlementId:
              null,

            eventId:
              null,

            type:
              "manual_adjustment",

            amount:
              signedAmount,

            currency,

            status:
              "available",

            descriptionCode:
              direction === "credit"
                ? "manual_credit"
                : "manual_debit",

            idempotencyKey:
              ledgerIdempotencyKey,

            availableAt:
              new Date(),

            heldUntil:
              null,

            settledAt:
              null,

            reversedEntryId:
              null,

            stripeObjectId:
              null,

            metadata: {
              direction,

              reason,

              adminId:
                session.user.id,

              requiresRecovery:
                direction ===
                "debit",
            },
          })

        await adjustment.save({
          session:
            databaseSession,
        })

        adjustmentId =
          adjustment._id.toString()

        if (
          direction ===
          "debit"
        ) {
          await EarlyPayoutRequest.updateMany(
            {
              promoterId:
                promoter._id,

              currency,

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
                  "balance_changed_after_manual_adjustment",
              },
            },

            {
              session:
                databaseSession,
            },
          )
        }
      },
    )

    await syncNotifications("balance_adjustment", adjustmentId)
    // A debit may have cancelled an early payout request.
    await syncNotifications("early_payout", promoter._id)

    return apiSuccess(
      {
        adjustment: {
          id:
            adjustmentId,

          amount:
            signedAmount,

          currency,

          direction,

          reason,
        },
      },
      201,
    )
  } catch (error) {
    const duplicateKey =
      error !== null &&
      typeof error ===
        "object" &&
      "code" in error &&
      error.code === 11000

    if (duplicateKey) {
      return apiError(
        "idempotency_key_conflict",
        409,
      )
    }

    console.error(
      "Manual promoter adjustment failed:",
      error,
    )

    return apiError(
      "manual_adjustment_failed",
      500,
    )
  } finally {
    await databaseSession.endSession()
  }
}