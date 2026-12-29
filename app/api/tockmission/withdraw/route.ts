// app/api/tockmission/withdraw/route.ts — withdraw available TockMission
// earnings (minimum US$20) to the user's Stripe Connect account.

import { NextResponse } from "next/server"

import { auth } from "@/auth"
import { handleWithdraw } from "@/lib/referrals/tockmissionRoutes"

export const runtime = "nodejs"

export async function POST() {
  const session = await auth()
  const result = await handleWithdraw(session?.user?.id ?? null)

  return NextResponse.json(result.body, { status: result.status })
}
