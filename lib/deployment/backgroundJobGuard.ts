// lib/deployment/backgroundJobGuard.ts
//
// Background jobs (Vercel cron jobs and worker endpoints) call
// refuseUnsafeBackgroundJob() before doing any work.
//
// On live (DEPLOY_ENV unset) it always allows the job and does no extra work.
//
// On staging it allows the job only when all of these hold:
//   1. the staging configuration has no problems (see environment.ts);
//   2. STRIPE_SECRET_KEY is a sandbox key (sk_test_ or rk_test_);
//   3. the connected database contains the staging marker document:
//        collection "deployment_markers", { _id: "environment", environment: "staging" }
//      The live database never has this document, so a staging job pointed
//      at the live database by mistake refuses to run.

import "server-only"

import {
  NextResponse,
} from "next/server"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  getStagingConfigurationProblems,
  isStagingDeployment,
  isTestStripeKey,
} from "./environment"

const MARKER_COLLECTION =
  "deployment_markers"

const MARKER_ID =
  "environment"

// A successful staging check is reused for a few minutes per server instance
// so every-minute jobs don't query the marker on each run. Refusals are never
// cached, so fixing the setup takes effect on the next run.
const CHECK_CACHE_MS =
  5 * 60 * 1000

let lastSuccessfulCheckAt = 0

interface StagingMarker {
  _id: string
  environment?: string
}

async function findStagingProblems(): Promise<string[]> {
  const problems = [
    ...getStagingConfigurationProblems(),
  ]

  if (
    !isTestStripeKey(
      process.env.STRIPE_SECRET_KEY,
    )
  ) {
    problems.push(
      "STRIPE_SECRET_KEY is not a Stripe sandbox key (sk_test_ or rk_test_).",
    )
  }

  // Don't connect to a database that already failed the name check.
  if (problems.length > 0) {
    return problems
  }

  const connection =
    await dbConnect()

  const database =
    connection.connection.db

  if (!database) {
    return [
      "The database connection is not ready.",
    ]
  }

  const marker =
    await database
      .collection<StagingMarker>(
        MARKER_COLLECTION,
      )
      .findOne({
        _id: MARKER_ID,
      })

  if (
    marker?.environment !==
    "staging"
  ) {
    problems.push(
      `The connected database has no staging marker (collection "${MARKER_COLLECTION}", _id "${MARKER_ID}", environment "staging").`,
    )
  }

  return problems
}

/**
 * Returns null when the job may run. On staging, returns a 503 response
 * (and logs why) when the job must not run.
 */
export async function refuseUnsafeBackgroundJob(
  jobName: string,
): Promise<NextResponse | null> {
  if (!isStagingDeployment()) {
    return null
  }

  if (
    Date.now() -
      lastSuccessfulCheckAt <
    CHECK_CACHE_MS
  ) {
    return null
  }

  let problems: string[]

  try {
    problems =
      await findStagingProblems()
  } catch (error) {
    problems = [
      `The staging safety check failed: ${
        error instanceof Error
          ? error.message
          : "unknown error"
      }`,
    ]
  }

  if (problems.length === 0) {
    lastSuccessfulCheckAt =
      Date.now()

    return null
  }

  console.error(
    `Staging safety check refused background job "${jobName}":`,
    problems,
  )

  return NextResponse.json(
    {
      ok: false,
      error:
        "staging_safety_check_failed",
    },
    {
      status: 503,
    },
  )
}
