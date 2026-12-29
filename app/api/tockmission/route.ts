// app/api/tockmission/route.ts — TockMission summary for the signed-in user.

import { NextResponse } from "next/server"
import { getLocale } from "next-intl/server"

import { auth } from "@/auth"
import { handleSummary } from "@/lib/referrals/tockmissionRoutes"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const session = await auth()
  const result = await handleSummary(session?.user?.id ?? null, await getLocale())

  return NextResponse.json(result.body, { status: result.status })
}
