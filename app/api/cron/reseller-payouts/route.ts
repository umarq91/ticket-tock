import {
  NextResponse,
} from "next/server"

import {
  processResellerPayout,
} from "@/lib/commerce/processResellerPayout"
import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  refuseUnsafeBackgroundJob,
} from "@/lib/deployment/backgroundJobGuard"
import {
  buildDueResellerPayoutQuery,
} from "@/lib/commerce/resellerPayoutRetry"
import ResellerPayout from "@/models/ResellerPayout"

export const runtime =
  "nodejs"

export const dynamic =
  "force-dynamic"

export const maxDuration =
  300

function isAuthorised(
  request: Request,
) {
  const cronSecret =
    process.env.CRON_SECRET

  if (!cronSecret) {
    return false
  }

  return (
    request.headers.get(
      "authorization",
    ) ===
    `Bearer ${cronSecret}`
  )
}

export async function GET(
  request: Request,
) {
  if (
    !process.env
      .CRON_SECRET
  ) {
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
    !isAuthorised(
      request,
    )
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
      "reseller-payouts",
    )

  if (refusal) {
    return refusal
  }

  await dbConnect()

  const payouts =
    await ResellerPayout.find(
      buildDueResellerPayoutQuery(
        new Date(),
      ),
    )
      .select(
        "_id",
      )
      .sort({
        eligibleAt: 1,
        createdAt: 1,
      })
      .limit(25)
      .lean()

  const results: {
    payoutId: string
    processed: boolean
    status?: string
    error?: string
  }[] = []

  for (
    const payout of
    payouts
  ) {
    const payoutId =
      payout._id.toString()

    try {
      const result =
        await processResellerPayout(
          payoutId,
        )

      results.push({
        payoutId,

        processed:
          true,

        status:
          result.status,
      })
    } catch (error) {
      console.error(
        "Scheduled reseller payout failed:",
        {
          payoutId,
          error,
        },
      )

      results.push({
        payoutId,

        processed:
          false,

        error:
          error instanceof Error
            ? error.message
            : "reseller_payout_failed",
      })
    }
  }

  return NextResponse.json({
    ok: true,

    checked:
      payouts.length,

    processed:
      results.filter(
        (result) =>
          result.processed,
      ).length,

    failed:
      results.filter(
        (result) =>
          !result.processed,
      ).length,

    results,
  })
}