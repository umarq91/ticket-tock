// scripts/test-reseller-payouts.mjs
//
// Tests for which TockTrade reseller payouts the hourly job picks up, and the
// check that stops a retry from paying a seller twice
// (lib/commerce/resellerPayoutRetry.ts).
// Run: npm run test:reseller-payouts
//
// Same approach as the other test scripts: Node's built-in test runner and
// the project's own TypeScript package. No network, database or credentials.

import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import os from "node:os"
import path from "node:path"
import { after, describe, test } from "node:test"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const ts = require("typescript")

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
)

const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "reseller-payouts-"))
after(() => fs.rmSync(outputDir, { recursive: true, force: true }))

const { outputText } = ts.transpileModule(
  fs.readFileSync(path.join(projectRoot, "lib/commerce/resellerPayoutRetry.ts"), "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
)
const compiled = path.join(outputDir, "resellerPayoutRetry.js")
fs.writeFileSync(compiled, outputText)

const {
  RESELLER_PAYOUT_MAX_ATTEMPTS,
  RESELLER_PAYOUT_RETRY_DELAY_MS,
  buildDueResellerPayoutQuery,
  findRefundForResellerPayout,
} = require(compiled)

// A small matcher for the query shapes the job uses ($lte, $lt, $in,
// $exists, $or), so the tests check real payouts against the real query.
function matches(doc, query) {
  return Object.entries(query).every(([key, condition]) => {
    if (key === "$or") {
      return condition.some((part) => matches(doc, part))
    }

    const value = doc[key]

    if (condition === null || typeof condition !== "object" || condition instanceof Date) {
      return value === condition
    }

    return Object.entries(condition).every(([operator, expected]) => {
      switch (operator) {
        case "$lte":
          return value !== undefined && value !== null && value <= expected
        case "$lt":
          return value !== undefined && value !== null && value < expected
        case "$in":
          return expected.includes(value)
        case "$exists":
          return (value !== undefined) === expected
        default:
          throw new Error(`Unsupported operator ${operator}`)
      }
    })
  })
}

const now = new Date("2026-11-27T15:00:00Z")
const hour = 60 * 60 * 1000
const due = (doc) => matches(doc, buildDueResellerPayoutQuery(now))
const past = new Date(now.getTime() - 24 * hour)

describe("which payouts the hourly job picks up", () => {
  test("pending and eligible payouts once their date has come", () => {
    assert.equal(due({ status: "pending", eligibleAt: past }), true)
    assert.equal(due({ status: "eligible", eligibleAt: past }), true)
  })

  test("nothing before its date", () => {
    const future = new Date(now.getTime() + hour)
    assert.equal(due({ status: "pending", eligibleAt: future }), false)
    assert.equal(due({ status: "failed", eligibleAt: future, failedAt: past, failureCount: 1 }), false)
  })

  test("a failed payout is retried an hour after the failure", () => {
    assert.equal(
      due({ status: "failed", eligibleAt: past, failedAt: new Date(now.getTime() - RESELLER_PAYOUT_RETRY_DELAY_MS), failureCount: 1 }),
      true,
    )
    assert.equal(
      due({ status: "failed", eligibleAt: past, failedAt: new Date(now.getTime() - 10 * 60 * 1000), failureCount: 1 }),
      false,
    )
  })

  test("retries stop after the maximum number of attempts", () => {
    assert.equal(
      due({ status: "failed", eligibleAt: past, failedAt: past, failureCount: RESELLER_PAYOUT_MAX_ATTEMPTS - 1 }),
      true,
    )
    assert.equal(
      due({ status: "failed", eligibleAt: past, failedAt: past, failureCount: RESELLER_PAYOUT_MAX_ATTEMPTS }),
      false,
    )
  })

  test("a failed payout saved before failureCount existed is retried", () => {
    assert.equal(due({ status: "failed", eligibleAt: past, failedAt: past }), true)
  })

  test("paid, cancelled, processing and recovery payouts are left alone", () => {
    for (const status of ["succeeded", "cancelled", "processing", "recovery_required"]) {
      assert.equal(due({ status, eligibleAt: past, failedAt: past, failureCount: 0 }), false, status)
    }
  })
})

describe("finding a refund Stripe already made", () => {
  const payoutId = "665f1c2b9a1e4b0012345678"
  const refund = (overrides) => ({
    id: "re_1",
    status: "succeeded",
    metadata: { refundType: "reseller_payout", resellerPayoutId: payoutId },
    ...overrides,
  })

  test("finds this payout's refund", () => {
    assert.equal(findRefundForResellerPayout([refund()], payoutId)?.id, "re_1")
    assert.equal(findRefundForResellerPayout([refund({ status: "pending" })], payoutId)?.id, "re_1")
  })

  test("ignores other payouts' refunds and ordinary refunds", () => {
    assert.equal(
      findRefundForResellerPayout(
        [
          refund({ metadata: { refundType: "reseller_payout", resellerPayoutId: "other" } }),
          refund({ metadata: { refundType: "customer_refund" } }),
          refund({ metadata: null }),
        ],
        payoutId,
      ),
      null,
    )
  })

  test("ignores failed or cancelled refunds, which moved no money", () => {
    assert.equal(
      findRefundForResellerPayout([refund({ status: "failed" }), refund({ status: "canceled" })], payoutId),
      null,
    )
  })
})
