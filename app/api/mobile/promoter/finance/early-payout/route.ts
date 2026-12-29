import {
  NextResponse,
} from "next/server"

import {
  z,
} from "zod"

import {
  EarlyPayoutError,
  requestEarlyPayout,
} from "@/lib/commerce/requestEarlyPayout"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import {
  COMMERCE_CURRENCIES,
} from "@/types/commerce"

export const runtime =
  "nodejs"

const requestSchema =
  z.object({
    currency:
      z.enum(
        COMMERCE_CURRENCIES,
      ),
  })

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

export async function POST(
  request: Request,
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
    "promoter"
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
    requestSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return jsonResponse(
      {
        success: false,

        error:
          "validation_failed",

        details:
          validation.error
            .flatten(),
      },
      422,
    )
  }

  try {
    const payoutRequest =
      await requestEarlyPayout({
        promoterId:
          mobileUser.id,

        currency:
          validation.data
            .currency,
      })

    return jsonResponse(
      {
        success: true,

        request:
          payoutRequest,
      },
      201,
    )
  } catch (error) {
    if (
      error instanceof
      EarlyPayoutError
    ) {
      return jsonResponse(
        {
          success: false,

          error:
            error.code,
        },
        error.status,
      )
    }

    console.error(
      "Mobile early payout request failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,

        error:
          "early_payout_request_failed",
      },
      500,
    )
  }
}