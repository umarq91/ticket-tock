import {
  Types,
} from "mongoose"

import {
  NextResponse,
} from "next/server"

import {
  z,
} from "zod"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import User from "@/models/User"

interface RouteProps {
  params: Promise<{
    userId: string
  }>
}

const promoterUpdateSchema =
  z
    .object({
      decision:
        z.enum([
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
              z.ZodIssueCode
                .custom,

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
              z.ZodIssueCode
                .custom,

            message:
              "Both fee rates must be supplied together.",
          })
        }
      },
    )

function jsonResponse(
  body: unknown,
  status = 200,
) {
  return NextResponse.json(
    body,
    {
      status,
      headers:
        mobileCorsHeaders,
    },
  )
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function PATCH(
  request: Request,
  {
    params,
  }: RouteProps,
) {
  const mobileUser =
    await requireMobileUser(
      request,
    )

  if (!mobileUser) {
    return jsonResponse(
      {
        success: false,
        error:
          "authentication_required",
      },
      401,
    )
  }

  if (
    mobileUser.role !==
    "admin"
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "access_denied",
      },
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
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_user_id",
      },
      400,
    )
  }

  let body: unknown

  try {
    body =
      await request.json()
  } catch {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_json",
      },
      400,
    )
  }

  const validation =
    promoterUpdateSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_promoter_update",

        details:
          validation.error
            .flatten(),
      },
      422,
    )
  }

  const {
    decision,
    customerServiceFeeRateBps,
    platformCommissionRateBps,
  } = validation.data

  try {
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

    if (!promoter) {
      return jsonResponse(
        {
          success: false,
          error:
            "promoter_not_found",
        },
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
      promoter
        .customerServiceFeeRateBps =
        customerServiceFeeRateBps

      promoter
        .platformCommissionRateBps =
        platformCommissionRateBps
    }

    await promoter.save()

    return jsonResponse({
      success: true,

      data: {
        promoter: {
          id:
            promoter._id
              .toString(),

          name:
            promoter.name,

          email:
            promoter.email,

          promoterStatus:
            promoter
              .promoterStatus,

          accountStatus:
            promoter
              .accountStatus,

          emailVerified:
            promoter
              .emailVerified
              ?.toISOString() ??
            null,

          customerServiceFeeRateBps:
            promoter
              .customerServiceFeeRateBps,

          platformCommissionRateBps:
            promoter
              .platformCommissionRateBps,
        },
      },
    })
  } catch (error) {
    console.error(
      "Mobile promoter update failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "promoter_update_failed",
      },
      500,
    )
  }
}