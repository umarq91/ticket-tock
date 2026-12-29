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
  EarlyPayoutError,
  requestEarlyPayout,
} from "@/lib/commerce/requestEarlyPayout"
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

export async function POST(
  request: Request,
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
    "promoter"
  ) {
    return apiError(
      "access_denied",
      403,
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
    requestSchema.safeParse(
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
    const payoutRequest =
      await requestEarlyPayout({
        promoterId:
          session.user.id,
        currency:
          validation.data
            .currency,
      })

    return apiSuccess(
      payoutRequest,
      201,
    )
  } catch (error) {
    if (
      error instanceof
      EarlyPayoutError
    ) {
      console.warn(
        "Early payout request refused:",
        error.code,
      )

      return apiError(
        error.code,
        error.status,
      )
    }

    console.error(
      "Early payout request failed:",
      error,
    )

    return apiError(
      "early_payout_request_failed",
      500,
    )
  }
}