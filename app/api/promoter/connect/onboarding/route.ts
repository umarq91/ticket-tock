import {
  NextResponse,
} from "next/server"
import {
  z,
} from "zod"

import {
  auth,
} from "@/auth"
import {
  ConnectAccountError,
  createPromoterAccountLink,
} from "@/lib/commerce/createPromoterAccountLink"
import {
  COMMERCE_CURRENCIES,
} from "@/types/commerce"
import { getPayoutRoute } from "@/lib/commerce/payoutCurrencies"

export const runtime =
  "nodejs"

const onboardingSchema =
  z.object({
    countryCode:
      z
        .string()
        .trim()
        .length(2)
        .transform((value) =>
          value.toUpperCase(),
        )
        .refine(
          (value) =>
            getPayoutRoute(value) !==
            null,
        ),

    currency:
      z.enum(
        COMMERCE_CURRENCIES,
      ),

    // Global Payouts countries only: individual or business.
    entityType:
      z
        .enum([
          "individual",
          "company",
        ])
        .optional(),
  })

export async function POST(
  request: Request,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code:
            "authentication_required",
        },
      },
      {
        status: 401,
      },
    )
  }

  if (
    session.user.role !==
    "promoter" &&
    session.user.role !==
    "admin"
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code:
            "access_denied",
        },
      },
      {
        status: 403,
      },
    )
  }

  if (
    session.user.role ===
    "promoter" &&
    session.user
      .promoterStatus !==
    "approved"
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code:
            "promoter_not_approved",
        },
      },
      {
        status: 403,
      },
    )
  }

  let body: unknown

  try {
    body =
      await request.json()
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code:
            "invalid_json",
        },
      },
      {
        status: 400,
      },
    )
  }

  const validation =
    onboardingSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code:
            "validation_failed",
        },
      },
      {
        status: 422,
      },
    )
  }

  try {
    const url =
      await createPromoterAccountLink({
        promoterId:
          session.user.id,
        countryCode:
          validation.data
            .countryCode,
        currency:
          validation.data
            .currency,

        entityType:
          validation.data
            .entityType,
      })

    return NextResponse.json({
      ok: true,
      url,
    })
  } catch (error) {
    if (
      error instanceof
      ConnectAccountError
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code:
              error.code,
          },
        },
        {
          status:
            error.status,
        },
      )
    }

    console.error(
      "Connect onboarding error:",
      error,
    )

    return NextResponse.json(
      {
        ok: false,
        error: {
          code:
            "connect_onboarding_failed",
        },
      },
      {
        status: 500,
      },
    )
  }
}