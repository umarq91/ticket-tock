// api/cron/external-resale

// Every 10 minutes: applies the TicketTock Market rules for tickets from
// other platforms (expired reservations, missed transfers, unanswered
// claims, payouts becoming due). See lib/commerce/externalResale.ts.

import {
  NextResponse,
} from "next/server"

import {
  runTranslationMaintenance,
} from "@/lib/translation/translationMaintenance"
import {
  refuseUnsafeBackgroundJob,
} from "@/lib/deployment/backgroundJobGuard"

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
      {
        ok: false,
        error: {
          code:
            "cron_secret_missing",
        },
      },
      {
        status: 503,
      },
    )
  }

  if (
    request.headers.get(
      "authorization",
    ) !==
    `Bearer ${cronSecret}`
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code:
            "access_denied",
        },
      },
      {
        status: 401,
      },
    )
  }

  const refusal =
    await refuseUnsafeBackgroundJob(
      "translations",
    )

  if (refusal) {
    return refusal
  }

  const summary =
    await runTranslationMaintenance()

  return NextResponse.json({
    ok: true,
    summary,
  })
}
