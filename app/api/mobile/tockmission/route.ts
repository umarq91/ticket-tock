// app/api/mobile/tockmission/route.ts — TockMission summary for the app.

import { NextResponse } from "next/server"

import { mobileCorsHeaders, mobileOptionsResponse } from "@/lib/mobile-auth/cors"
import { requireMobileUser } from "@/lib/mobile-auth/require-mobile-user"
import { handleSummary } from "@/lib/referrals/tockmissionRoutes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function GET(request: Request) {
  const user = await requireMobileUser(request)
  const locale = new URL(request.url).searchParams.get("locale") ?? request.headers.get("accept-language") ?? "es"
  const result = await handleSummary(user?.id ?? null, locale)

  return NextResponse.json(result.body, { status: result.status, headers: mobileCorsHeaders })
}
