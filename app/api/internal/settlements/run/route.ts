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
  runSettlementWorker,
} from "@/lib/commerce/runSettlementWorker"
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
  const expectedSecrets = [
    process.env
      .CRON_SECRET,

    process.env
      .SETTLEMENT_WORKER_SECRET,
  ].filter(
    (
      secret,
    ): secret is string =>
      Boolean(secret),
  )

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

  const authorised =
    Boolean(
      receivedSecret,
    ) &&
    expectedSecrets.some(
      (expectedSecret) =>
        secretsMatch(
          receivedSecret,
          expectedSecret,
        ),
    )

  if (
    expectedSecrets.length ===
    0 ||
    !authorised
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
      "settlements",
    )

  if (refusal) {
    return refusal
  }

  try {
    const result =
      await runSettlementWorker()

    return NextResponse.json({
      ok: true,
      ...result,
    })
  } catch (error) {
    console.error(
      "Settlement worker failed:",
      error,
    )

    return NextResponse.json(
      {
        ok: false,
        error:
          "settlement_worker_failed",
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