// app/api/mobile/account/tock-credit/route.ts
//
// The signed-in customer's TockCredit balance, per currency, in major units:
// amount is ready to spend, pending unlocks after its event
// (lib/pricing/priceDropGuarantee.ts).

import {
  NextResponse,
} from "next/server"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"
import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"
import {
  PRICE_DROP_GUARANTEE_ENABLED,
} from "@/lib/features"
import {
  getTockCreditBalance,
} from "@/lib/pricing/priceDropGuarantee"
import {
  getLastTockCreditUse,
} from "@/lib/pricing/tockCreditSpending"
import {
  toMajorUnits,
} from "@/lib/pricing/currencyUnits"

export const runtime =
  "nodejs"

export const dynamic =
  "force-dynamic"

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function GET(
  request: Request,
) {
  const user =
    await requireMobileUser(
      request,
    )

  if (!user) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Authentication required",
      },
      {
        status: 401,
        headers:
          mobileCorsHeaders,
      },
    )
  }

  try {
    const [balances, lastUsedAt] =
      await Promise.all([
        getTockCreditBalance(
          user.id,
        ),
        getLastTockCreditUse(
          user.id,
        ),
      ])

    return NextResponse.json(
      {
        success: true,
        guarantee:
          PRICE_DROP_GUARANTEE_ENABLED,
        // ISO date credit last went on a ticket, for "All used".
        lastUsedAt:
          lastUsedAt?.toISOString() ?? null,
        balances:
          balances.map(
            (balance) => ({
              currency:
                balance.currency,
              // Ready to spend.
              amount:
                toMajorUnits(
                  balance.amount,
                  balance.currency,
                ),
              // Unlocks after its event.
              pending:
                toMajorUnits(
                  balance.pending,
                  balance.currency,
                ),
              // ISO date the soonest ready credit must be used by.
              useBy:
                balance.useBy,
            }),
          ),
      },
      {
        headers:
          mobileCorsHeaders,
      },
    )
  } catch (error) {
    console.error(
      "Mobile TockCredit balance failed:",
      error,
    )

    return NextResponse.json(
      {
        success: false,
        message:
          "TockCredit is unavailable right now.",
      },
      {
        status: 500,
        headers:
          mobileCorsHeaders,
      },
    )
  }
}
