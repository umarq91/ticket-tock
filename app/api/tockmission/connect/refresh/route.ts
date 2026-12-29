// app/api/tockmission/connect/refresh/route.ts — the Stripe onboarding link
// expired; send the user back to start it again.

import { NextResponse } from "next/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function GET(request: Request) {
  return NextResponse.redirect(new URL("/tockmission?connect=refresh", request.url))
}
