// app/api/tockmission/connect/return/route.ts — back from Stripe onboarding.
// The TockMission page refreshes the account state when it loads.

import { NextResponse } from "next/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function GET(request: Request) {
  return NextResponse.redirect(new URL("/tockmission?connect=returned", request.url))
}
