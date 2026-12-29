// app/api/mobile/resale/event-suggestions/route.ts — the app's "Sell a ticket
// from another app" form: events already listed on TockTrade whose name
// matches what the seller typed (?q=), so one tap fills the event details.

import { NextResponse } from "next/server"

import { suggestExternalEvents } from "@/lib/commerce/externalEventSuggestions"
import { EXTERNAL_RESALE_ENABLED } from "@/lib/features"
import { mobileCorsHeaders, mobileOptionsResponse } from "@/lib/mobile-auth/cors"
import { requireMobileUser } from "@/lib/mobile-auth/require-mobile-user"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function OPTIONS() {
  return mobileOptionsResponse()
}

function respond(body: unknown, status: number) {
  return NextResponse.json(body, {
    status,
    headers: { ...mobileCorsHeaders, "Cache-Control": "no-store" },
  })
}

export async function GET(request: Request) {
  if (!EXTERNAL_RESALE_ENABLED) {
    return respond({ success: false, error: "not_found" }, 404)
  }

  const user = await requireMobileUser(request)

  if (!user) {
    return respond({ success: false, error: "authentication_required" }, 401)
  }

  const query = new URL(request.url).searchParams.get("q") ?? ""

  try {
    const suggestions = await suggestExternalEvents(query)

    return respond({ success: true, data: { suggestions } }, 200)
  } catch (error) {
    console.error("External event suggestions failed:", error)

    return respond({ success: false, error: "suggestions_failed" }, 500)
  }
}
