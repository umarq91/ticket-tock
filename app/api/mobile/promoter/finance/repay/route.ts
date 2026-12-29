import { localeSchema } from "@/lib/validation/locale"
import {
  NextResponse,
} from "next/server"

import {
  z,
} from "zod"

import {
  BalanceRepaymentError,
  createBalanceRepaymentCheckout,
} from "@/lib/commerce/createBalanceRepaymentCheckout"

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

const repaymentSchema =
  z.object({
    currency:
      z.enum(
        COMMERCE_CURRENCIES,
      ),

    locale:
      localeSchema
        .default(
          "es-MX",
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
    repaymentSchema.safeParse(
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
    const checkout =
      await createBalanceRepaymentCheckout({
        promoterId:
          mobileUser.id,

        currency:
          validation.data
            .currency,

        locale:
          validation.data
            .locale,
      })

    return jsonResponse({
      success: true,

      checkout,
    })
  } catch (error) {
    if (
      error instanceof
      BalanceRepaymentError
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
      "Mobile balance repayment checkout failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,

        error:
          "repayment_checkout_failed",
      },
      500,
    )
  }
}