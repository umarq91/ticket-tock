// app/api/cron/tockmission/route.ts
//
// TockMission, hourly: moves referral earnings from "pending" to
// "available" once their event has ended plus the hold period
// (TOCKMISSION_CONFIG.holdDays). Does nothing while TockMission is off.

import {
  NextResponse,
} from "next/server"

import {
  refuseUnsafeBackgroundJob,
} from "@/lib/deployment/backgroundJobGuard"
import { TOCKMISSION_ENABLED } from "@/lib/features"
import { releaseDueReferralEarnings } from "@/lib/referrals/referralEarnings"

export const runtime =
  "nodejs"

export const dynamic =
  "force-dynamic"

export const maxDuration =
  300

export async function GET(
  request: Request,
) {
  const cronSecret =
    process.env.CRON_SECRET

  if (!cronSecret) {
    return NextResponse.json(
      { ok: false, error: { code: "cron_secret_missing" } },
      { status: 503 },
    )
  }

  if (
    request.headers.get("authorization") !==
    `Bearer ${cronSecret}`
  ) {
    return NextResponse.json(
      { ok: false, error: { code: "access_denied" } },
      { status: 401 },
    )
  }

  if (!TOCKMISSION_ENABLED) {
    return NextResponse.json({ ok: true, skipped: "tockmission_disabled" })
  }

  const refusal =
    await refuseUnsafeBackgroundJob(
      "tockmission",
    )

  if (refusal) {
    return refusal
  }

  const released =
    await releaseDueReferralEarnings()

  return NextResponse.json({
    ok: true,
    released,
  })
}
