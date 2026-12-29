import {
  redirect,
} from "next/navigation"

import {
  auth,
} from "@/auth"

import {
  createPromoterAccountLink,
} from "@/lib/commerce/createPromoterAccountLink"

import {
  dbConnect,
} from "@/lib/dbConnect"

import PromoterAccount from "@/models/PromoterAccount"

import type {
  PayoutCountry,
} from "@/lib/commerce/payoutCurrencies"

export const runtime =
  "nodejs"

export async function GET() {
  const session =
    await auth()

  if (!session?.user?.id) {
    redirect(
      "/signin?callbackUrl=/dashboard/payouts",
    )
  }

  try {
    await dbConnect()

    const promoterAccount =
      await PromoterAccount.findOne({
        promoterId:
          session.user.id,
      })
        .select(
          "countryCode defaultCurrency",
        )
        .lean()

    if (!promoterAccount) {
      redirect(
        "/dashboard/payouts?connect=missing",
      )
    }

    const onboardingUrl =
      await createPromoterAccountLink({
        promoterId:
          session.user.id,

        countryCode:
          promoterAccount
            .countryCode as
            PayoutCountry,

        currency:
          promoterAccount
            .defaultCurrency,
      })

    redirect(
      onboardingUrl,
    )
  } catch (error) {
    console.error(
      "Connect refresh error:",
      error,
    )

    redirect(
      "/dashboard/payouts?connect=error",
    )
  }
}