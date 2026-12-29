// app/api/cron/tockcredit-reminders/route.ts
//
// Daily: emails customers whose TockCredit expires within 30 days
// (lib/pricing/tockCreditReminders.ts).

import {
  NextResponse,
} from "next/server"

import {
  refuseUnsafeBackgroundJob,
} from "@/lib/deployment/backgroundJobGuard"
import { sendDueTockCreditReminders } from "@/lib/pricing/tockCreditReminders"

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

  const refusal =
    await refuseUnsafeBackgroundJob(
      "tockcredit-reminders",
    )

  if (refusal) {
    return refusal
  }

  const result =
    await sendDueTockCreditReminders()

  return NextResponse.json({
    ok: true,
    ...result,
  })
}
