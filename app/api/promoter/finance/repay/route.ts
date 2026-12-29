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
  BalanceRepaymentError,
  createBalanceRepaymentCheckout,
} from "@/lib/commerce/createBalanceRepaymentCheckout"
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
    repaymentSchema.safeParse(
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
      await createBalanceRepaymentCheckout({
        promoterId:
          session.user.id,
        currency:
          validation.data
            .currency,
        locale,
      })

    return apiSuccess(
      checkout,
    )
  } catch (error) {
    if (
      error instanceof
      BalanceRepaymentError
    ) {
      return apiError(
        error.code,
        error.status,
      )
    }

    console.error(
      "Balance repayment checkout failed:",
      error,
    )

    return apiError(
      "repayment_checkout_failed",
      500,
    )
  }
}