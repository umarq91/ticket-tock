// app/api/mobile/tockmission/connect/onboarding/route.ts — Stripe Connect
// Express onboarding link for the app; returns via /mobile/tockmission/*.

import { NextResponse } from "next/server"

import { mobileCorsHeaders, mobileOptionsResponse } from "@/lib/mobile-auth/cors"
import { requireMobileUser } from "@/lib/mobile-auth/require-mobile-user"
import { handleOnboarding } from "@/lib/referrals/tockmissionRoutes"

export const runtime = "nodejs"

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function POST(request: Request) {
  const user = await requireMobileUser(request)
  const result = await handleOnboarding(user?.id ?? null, request, "mobile")

  return NextResponse.json(result.body, { status: result.status, headers: mobileCorsHeaders })
}
