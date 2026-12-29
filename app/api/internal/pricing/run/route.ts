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
  refuseUnsafeBackgroundJob,
} from "@/lib/deployment/backgroundJobGuard"
import {
  applyDuePriceDrops,
} from "@/lib/pricing/applyDuePriceDrops"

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
      .CRON_SECRET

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
      "pricing",
    )

  if (refusal) {
    return refusal
  }

  try {
    const result =
      await applyDuePriceDrops(
        200,
      )

    return NextResponse.json({
      ok: true,
      ...result,
    })
  } catch (error) {
    console.error(
      "Pricing worker failed:",
      error,
    )

    return NextResponse.json(
      {
        ok: false,
        error:
          "pricing_worker_failed",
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