// app/api/mobile/tockmission/withdraw/route.ts — withdraw from the app.

import { NextResponse } from "next/server"

import { mobileCorsHeaders, mobileOptionsResponse } from "@/lib/mobile-auth/cors"
import { requireMobileUser } from "@/lib/mobile-auth/require-mobile-user"
import { handleWithdraw } from "@/lib/referrals/tockmissionRoutes"

export const runtime = "nodejs"

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function POST(request: Request) {
  const user = await requireMobileUser(request)
  const result = await handleWithdraw(user?.id ?? null)

  return NextResponse.json(result.body, { status: result.status, headers: mobileCorsHeaders })
}
