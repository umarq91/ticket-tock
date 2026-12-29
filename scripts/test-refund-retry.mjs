// scripts/test-refund-retry.mjs
//
// Sending an approved ticket refund to Stripe again after it failed: a real
// new attempt, but never a second refund. Also: a text asked for in a named
// language comes back in that language, not the visitor's.
// Run: npm run test:refund-retry
//
// Node's built-in test runner, with a stand-in for Stripe. No network,
// database or credentials.
import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { beforeEach, test } from "node:test"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const ts = require("typescript")
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

// Runs one project module with stand-ins for what it imports.
function load(file, modules) {
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  })
  const mod = { exports: {} }
  new Function("require", "module", "exports", outputText)(
    name => {
      if (name in modules) return modules[name]
      if (name.startsWith("../messages/")) return require(path.join(root, name.slice(3)))
      throw new Error(`Unexpected import: ${name}`)
    }, mod, mod.exports)
  return mod.exports
}

let existing, created, answer
const stripe = {
  refunds: {
    list: async () => ({ data: existing }),
    create: async (body, options) => {
      created.push({ ...body, key: options.idempotencyKey })
      return answer
    },
  },
}
const { sendApprovedRefund } = load("lib/commerce/approvedRefund.ts", {
  "server-only": {}, "@/lib/stripe": { stripe }, "@/models/TicketRefund": { default: {} },
})
const failedAt = new Date("2026-12-01T10:00:00Z")
const send = (extra = {}) => sendApprovedRefund({
  refundId: "r1", paymentIntentId: "pi_1", amount: 500, reviewedBy: "admin", failedAt: null, ...extra,
})
const old = (extra = {}) => ({ id: "re_old", amount: 500, status: "succeeded", metadata: { refundRequestId: "r1" }, ...extra })

beforeEach(() => {
  existing = []
  created = []
  answer = { id: "re_new", status: "pending" }
})

test("the first attempt always uses the same key, so a double click refunds once", async () => {
  await send()
  await send()
  assert.deepEqual(created.map(call => call.key), ["approved-refund-r1", "approved-refund-r1"])
})
test("a retry uses a new key for each recorded failure", async () => {
  existing = [old({ status: "failed" }), old({ status: "canceled" }), old({ metadata: { refundRequestId: "r2" } })]
  assert.equal((await send({ failedAt })).id, "re_new")
  await send({ failedAt })
  await send({ failedAt: new Date(+failedAt + 1) })
  assert.equal(new Set(created.map(call => call.key)).size, 2)
  assert.ok(created.every(call => call.key !== "approved-refund-r1"))
})
test("a retry picks up a refund Stripe already accepted instead of paying twice", async () => {
  existing = [old()]
  assert.equal((await send({ failedAt })).id, "re_old")
  assert.equal(created.length, 0)
})
test("a different amount than Stripe already refunded stops the retry", async () => {
  existing = [old({ amount: 450 })]
  await assert.rejects(send({ failedAt }), /different amount/)
  assert.equal(created.length, 0)
})
test("a refund Stripe answers with 'failed' counts as a failure", async () => {
  answer = { id: "re_new", status: "failed", failure_reason: "expired_or_canceled_card" }
  await assert.rejects(send(), /expired_or_canceled_card/)
})

test("a text asked for by language ignores the visitor's own", async () => {
  const visitor = { cookie: "en" }
  const config = load("i18n/request.ts", {
    "next/headers": {
      cookies: async () => ({ get: () => ({ value: visitor.cookie }) }),
      headers: async () => ({ get: () => "en" }),
    },
    "next-intl/server": { getRequestConfig: fn => fn },
    "@/i18n/config": load("i18n/config.ts", {}),
  }).default
  for (const [asked, expected] of [["es", "es-MX"], ["es-MX", "es-MX"], ["es-CL", "es-MX"], ["pt-BR", "pt-BR"], ["en", "en"], [undefined, "en"]]) {
    const result = await config({ locale: asked })
    assert.equal(result.locale, expected)
    assert.deepEqual(result.messages.Emails, require(path.join(root, `messages/${expected}.json`)).Emails)
  }
})
