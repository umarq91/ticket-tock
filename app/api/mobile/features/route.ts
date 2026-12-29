// app/api/mobile/features/route.ts
//
// Product switches the app follows, so the live app can open or close
// TockTrade without a new app release. No sign-in needed; nothing secret.

import {
  NextResponse,
} from "next/server"

import {
  EXTERNAL_RESALE_ENABLED,
  PRIMARY_TICKETING_ENABLED,
  PRICE_DROP_GUARANTEE_ENABLED,
  RESALE_ENABLED,
  TOCKMISSION_ENABLED,
} from "@/lib/features"
import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

export const dynamic =
  "force-dynamic"

export function OPTIONS() {
  return mobileOptionsResponse()
}

export function GET() {
  return NextResponse.json(
    {
      success: true,

      features: {
        primaryTicketing: PRIMARY_TICKETING_ENABLED,
        resaleOnly: !PRIMARY_TICKETING_ENABLED,
        // TockTrade for TicketTock tickets.
        resale:
          RESALE_ENABLED,

        // TockTrade for tickets bought on other platforms.
        externalResale:
          EXTERNAL_RESALE_ENABLED,

        // TockMission referral program.
        tockMission:
          PRIMARY_TICKETING_ENABLED && TOCKMISSION_ENABLED,

        // Price-drop guarantee: the difference goes to TockCredit.
        priceDropGuarantee:
          PRIMARY_TICKETING_ENABLED && PRICE_DROP_GUARANTEE_ENABLED,
      },
    },
    {
      headers: {
        ...mobileCorsHeaders,
        "Cache-Control":
          "public, max-age=60",
      },
    },
  )
}
