// api/cron/notifications
// Every 5 minutes: reminders that depend on the clock, and anything missed by
// a crash or a bulk update. See sweepNotifications in lib/notifications/sync.ts.
import { NextResponse } from "next/server"

import { refuseUnsafeBackgroundJob } from "@/lib/deployment/backgroundJobGuard"
import { sweepNotifications } from "@/lib/notifications/sync"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 300

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret) {
    return NextResponse.json({ ok: false, error: { code: "cron_secret_missing" } }, { status: 503 })
  }
  if (request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ ok: false, error: { code: "access_denied" } }, { status: 401 })
  }
  const refusal = await refuseUnsafeBackgroundJob("notifications")
  if (refusal) return refusal

  return NextResponse.json({ ok: true, summary: await sweepNotifications() })
}
