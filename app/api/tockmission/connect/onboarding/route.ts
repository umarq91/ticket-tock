// app/api/tockmission/connect/onboarding/route.ts — Stripe Connect Express
// onboarding link for TockMission payouts (identity + bank via Stripe).

import { NextResponse } from "next/server"

import { auth } from "@/auth"
import { handleOnboarding } from "@/lib/referrals/tockmissionRoutes"

export const runtime = "nodejs"

export async function POST(request: Request) {
  const session = await auth()
  const result = await handleOnboarding(session?.user?.id ?? null, request, "web")

  return NextResponse.json(result.body, { status: result.status })
}
