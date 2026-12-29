// app/api/cron/release-reservations/route.ts

import type {
  NextRequest,
} from "next/server"

import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
import {
  releaseExpiredReservations,
} from "@/lib/commerce/releaseExpiredReservations"
import {
  refuseUnsafeBackgroundJob,
} from "@/lib/deployment/backgroundJobGuard"

async function runCleanup(
  request: NextRequest,
) {
  const expectedSecret =
    process.env.CRON_SECRET

  const authorization =
    request.headers.get(
      "authorization",
    )

  if (
    !expectedSecret ||
    authorization !==
    `Bearer ${expectedSecret}`
  ) {
    return apiError(
      "access_denied",
      403,
    )
  }

  const refusal =
    await refuseUnsafeBackgroundJob(
      "release-reservations",
    )

  if (refusal) {
    return refusal
  }

  try {
    const result =
      await releaseExpiredReservations(
        100,
      )

    return apiSuccess(
      result,
    )
  } catch (error) {
    console.error(
      "Reservation cleanup error:",
      error,
    )

    return apiError(
      "reservation_cleanup_failed",
      500,
    )
  }
}

export async function GET(
  request: NextRequest,
) {
  return runCleanup(request)
}

export async function POST(
  request: NextRequest,
) {
  return runCleanup(request)
}