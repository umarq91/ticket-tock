import {
  redirect,
} from "next/navigation"

import {
  auth,
} from "@/auth"

import {
  syncPromoterAccount,
} from "@/lib/commerce/syncPromoterAccount"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  stripe,
} from "@/lib/stripe"

import PromoterAccount from "@/models/PromoterAccount"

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

  await dbConnect()

  const promoterAccount =
    await PromoterAccount.findOne({
      promoterId:
        session.user.id,
    })
      .select(
        "stripeConnectedAccountId",
      )
      .lean()

  if (!promoterAccount) {
    redirect(
      "/dashboard/payouts?connect=missing",
    )
  }

  let accountClosed =
    false

  try {
    const stripeAccount =
      await stripe.v2.core.accounts.retrieve(
        promoterAccount
          .stripeConnectedAccountId,
        {
          include: [
            "configuration.recipient",
            "identity",
            "defaults",
            "requirements",
          ],
        },
      )

    accountClosed =
      Boolean(
        stripeAccount.closed,
      )

    if (!accountClosed) {
      await syncPromoterAccount(
        stripeAccount,
      )
    }
  } catch (error) {
    console.error(
      "Connect return error:",
      error,
    )

    redirect(
      "/dashboard/payouts?connect=error",
    )
  }

  if (accountClosed) {
    redirect(
      "/dashboard/payouts?connect=closed",
    )
  }

  redirect(
    "/dashboard/payouts?connect=returned",
  )
}