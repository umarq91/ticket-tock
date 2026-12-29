import {
  timingSafeEqual,
} from "crypto"
import type {
  NextRequest,
} from "next/server"
import {
  NextResponse,
} from "next/server"

import {
  releaseExpiredReservations,
} from "@/lib/commerce/releaseExpiredReservations"
import {
  refuseUnsafeBackgroundJob,
} from "@/lib/deployment/backgroundJobGuard"

export const runtime =
  "nodejs"

export const dynamic =
  "force-dynamic"

function secretsMatch(
  received: string,
  expected: string,
) {
  const receivedBuffer =
    Buffer.from(received)

  const expectedBuffer =
    Buffer.from(expected)

  if (
    receivedBuffer.length !==
    expectedBuffer.length
  ) {
    return false
  }

  return timingSafeEqual(
    receivedBuffer,
    expectedBuffer,
  )
}

async function runWorker(
  request: NextRequest,
) {
  const expectedSecret =
    process.env
      .RESERVATION_WORKER_SECRET

  const authorization =
    request.headers.get(
      "authorization",
    )

  const receivedSecret =
    authorization?.startsWith(
      "Bearer ",
    )
      ? authorization.slice(
          7,
        )
      : ""

  if (
    !expectedSecret ||
    !receivedSecret ||
    !secretsMatch(
      receivedSecret,
      expectedSecret,
    )
  ) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "unauthorised",
      },
      {
        status: 401,
      },
    )
  }

  const refusal =
    await refuseUnsafeBackgroundJob(
      "reservations-release-worker",
    )

  if (refusal) {
    return refusal
  }

  try {
    const result =
      await releaseExpiredReservations(
        200,
      )

    return NextResponse.json({
      ok: true,
      ...result,
    })
  } catch (error) {
    console.error(
      "Reservation expiry worker failed:",
      error,
    )

    return NextResponse.json(
      {
        ok: false,
        error:
          "reservation_worker_failed",
      },
      {
        status: 500,
      },
    )
  }
}

export async function GET(
  request: NextRequest,
) {
  return runWorker(
    request,
  )
}

export async function POST(
  request: NextRequest,
) {
  return runWorker(
    request,
  )
}