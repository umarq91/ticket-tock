import {
  Types,
} from "mongoose"
import type {
  NextRequest,
} from "next/server"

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
import User from "@/models/User"
import { syncNotifications } from "@/lib/notifications/sync"
import z from "zod"

interface PromoterReviewRouteProps {
  params: Promise<{
    userId: string
  }>
}

const promoterUpdateSchema =
  z
    .object({
      decision: z
        .enum([
          "approved",
          "rejected",
        ])
        .optional(),

      customerServiceFeeRateBps:
        z.number()
          .int()
          .min(0)
          .max(10000)
          .optional(),

      platformCommissionRateBps:
        z.number()
          .int()
          .min(0)
          .max(10000)
          .optional(),
    })
    .superRefine(
      (
        input,
        context,
      ) => {
        const hasCustomerFee =
          input
            .customerServiceFeeRateBps !==
          undefined

        const hasCommission =
          input
            .platformCommissionRateBps !==
          undefined

        if (
          !input.decision &&
          !hasCustomerFee &&
          !hasCommission
        ) {
          context.addIssue({
            code:
              z.ZodIssueCode.custom,

            message:
              "No promoter changes were supplied.",
          })
        }

        if (
          hasCustomerFee !==
          hasCommission
        ) {
          context.addIssue({
            code:
              z.ZodIssueCode.custom,

            message:
              "Both fee rates must be supplied together.",
          })
        }
      },
    )

export async function PATCH(
  request: NextRequest,
  {
    params,
  }: PromoterReviewRouteProps,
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

  let requestBody: unknown

  try {
    requestBody =
      await request.json()
  } catch {
    return apiError(
      "invalid_json",
      400,
    )
  }

  const validationResult =
    promoterUpdateSchema.safeParse(
      requestBody,
    )

  if (
    !validationResult.success
  ) {
    return apiError(
      "invalid_promoter_update",
      422,
      validationResult.error.flatten(),
    )
  }

  const {
    decision,
    customerServiceFeeRateBps,
    platformCommissionRateBps,
  } = validationResult.data

  await dbConnect()

  const promoter =
    await User.findOne({
      _id:
        new Types.ObjectId(
          userId,
        ),

      role: "promoter",
    })

  if (!promoter) {
    return apiError(
      "promoter_not_found",
      404,
    )
  }

  if (decision) {
    promoter.promoterStatus =
      decision
  }

  if (
    customerServiceFeeRateBps !==
    undefined &&
    platformCommissionRateBps !==
    undefined
  ) {
    promoter.customerServiceFeeRateBps =
      customerServiceFeeRateBps

    promoter.platformCommissionRateBps =
      platformCommissionRateBps
  }

  await promoter.save()

  if (decision) {
    await syncNotifications("promoter", promoter._id)
  }

  return apiSuccess({
    promoter: {
      id:
        promoter._id.toString(),

      name:
        promoter.name,

      email:
        promoter.email,

      promoterStatus:
        promoter.promoterStatus,

      customerServiceFeeRateBps:
        promoter
          .customerServiceFeeRateBps,

      platformCommissionRateBps:
        promoter
          .platformCommissionRateBps,
    },
  })
}