import type {
  NextRequest,
} from "next/server"

import {
  getLocale,
} from "next-intl/server"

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
  createResaleCheckoutSession,
  ResaleCheckoutError,
} from "@/lib/commerce/createResaleCheckoutSession"

const checkoutSchema =
  z.object({
    resaleOrderId:
      z.string()
        .trim()
        .min(1),
  })

export async function POST(
  request: NextRequest,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return apiError(
      "authentication_required",
      401,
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
    checkoutSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return apiError(
      "validation_failed",
      422,
      validation.error.flatten(),
    )
  }

  try {
    const locale =
      await getLocale()

    const checkout =
      await createResaleCheckoutSession({
        resaleOrderId:
          validation.data
            .resaleOrderId,

        buyerId:
          session.user.id,

        locale,
      })

    return apiSuccess({
      resaleOrderId:
        checkout.resaleOrderId,

      checkoutUrl:
        checkout.checkoutUrl,

      sessionId:
        checkout.sessionId,
    })
  } catch (error) {
    if (
      error instanceof
      ResaleCheckoutError
    ) {
      return apiError(
        error.code,
        error.status,
      )
    }

    console.error(
      "Resale checkout route failed:",
      error,
    )

    return apiError(
      "resale_checkout_failed",
      500,
    )
  }
}