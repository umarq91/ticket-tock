import {
  NextResponse,
} from "next/server"

import {
  z,
} from "zod"

import {
  ConnectAccountError,
  createPromoterAccountLink,
} from "@/lib/commerce/createPromoterAccountLink"

import {
  getPayoutRoute,
} from "@/lib/commerce/payoutCurrencies"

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

export const dynamic =
  "force-dynamic"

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

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function POST(
  request:
    Request,
) {
  const user =
    await requireMobileUser(
      request,
    )

  if (!user) {
    return NextResponse.json(
      {
        ok:
          false,

        error: {
          code:
            "authentication_required",
        },
      },
      {
        status:
          401,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  if (
    user.role !==
      "promoter" &&
    user.role !==
      "admin"
  ) {
    return NextResponse.json(
      {
        ok:
          false,

        error: {
          code:
            "access_denied",
        },
      },
      {
        status:
          403,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  if (
    user.role ===
      "promoter" &&
    user.promoterStatus !==
      "approved"
  ) {
    return NextResponse.json(
      {
        ok:
          false,

        error: {
          code:
            "promoter_not_approved",
        },
      },
      {
        status:
          403,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  let body:
    unknown

  try {
    body =
      await request.json()
  } catch {
    return NextResponse.json(
      {
        ok:
          false,

        error: {
          code:
            "invalid_json",
        },
      },
      {
        status:
          400,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  const validation =
    onboardingSchema.safeParse(
      body,
    )

  if (
    !validation.success
  ) {
    return NextResponse.json(
      {
        ok:
          false,

        error: {
          code:
            "validation_failed",
        },
      },
      {
        status:
          422,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  try {
    const url =
      await createPromoterAccountLink({
        promoterId:
          user.id,

        countryCode:
          validation.data
            .countryCode,

        currency:
          validation.data
            .currency,

        entityType:
          validation.data
            .entityType,

        flow:
          "mobile",
      })

    return NextResponse.json(
      {
        ok:
          true,

        url,
      },
      {
        status:
          200,

        headers:
          mobileCorsHeaders,
      },
    )
  } catch (error) {
    if (
      error instanceof
        ConnectAccountError
    ) {
      return NextResponse.json(
        {
          ok:
            false,

          error: {
            code:
              error.code,
          },
        },
        {
          status:
            error.status,

          headers:
            mobileCorsHeaders,
        },
      )
    }

    console.error(
      "Mobile Connect onboarding failed:",
      error,
    )

    return NextResponse.json(
      {
        ok:
          false,

        error: {
          code:
            "connect_onboarding_failed",
        },
      },
      {
        status:
          500,

        headers:
          mobileCorsHeaders,
      },
    )
  }
}