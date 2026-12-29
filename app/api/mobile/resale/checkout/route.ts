import { localeSchema } from "@/lib/validation/locale"
import {
  NextResponse,
} from "next/server"

import {
  z,
} from "zod"

import {
  createResaleCheckoutSession,
  ResaleCheckoutError,
} from "@/lib/commerce/createResaleCheckoutSession"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

const checkoutSchema =
  z.object({
    resaleOrderId:
      z.string()
        .trim()
        .min(1),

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
    checkoutSchema.safeParse(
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
      await createResaleCheckoutSession({
        resaleOrderId:
          validation.data
            .resaleOrderId,

        buyerId:
          mobileUser.id,

        locale:
          validation.data
            .locale,

        source:
          "mobile",
      })

    return jsonResponse({
      success: true,

      data: {
        resaleOrderId:
          checkout.resaleOrderId,

        checkoutUrl:
          checkout.checkoutUrl,

        sessionId:
          checkout.sessionId,
      },
    })
  } catch (error) {
    if (
      error instanceof
      ResaleCheckoutError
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
      "Mobile resale checkout failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "resale_checkout_failed",
      },
      500,
    )
  }
}