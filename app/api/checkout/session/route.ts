// app/api/checkout/session/route.ts

import type {
  NextRequest,
} from "next/server"
import {
  getLocale,
} from "next-intl/server"

import {
  auth,
} from "@/auth"
import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
import {
  CheckoutError,
  createCheckoutSession,
} from "@/lib/commerce/createCheckoutSession"
import {
  createCheckoutSessionSchema,
} from "@/lib/validation/checkoutSession"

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
    createCheckoutSessionSchema.safeParse(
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
      await createCheckoutSession({
        orderId:
          validation.data
            .orderId,

        customerId:
          session.user.id,

        locale,
      })

    return apiSuccess(
      checkout,
      checkout.reused
        ? 200
        : 201,
    )
  } catch (error) {
    if (
      error instanceof
      CheckoutError
    ) {
      return apiError(
        error.code,
        error.status,
      )
    }

    console.error(
      "Checkout Session error:",
      error,
    )

    return apiError(
      "checkout_creation_failed",
      500,
    )
  }
}