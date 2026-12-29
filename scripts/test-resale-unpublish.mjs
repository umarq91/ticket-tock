// No DB, credentials or network needed. Run: node --test scripts/test-resale-unpublish.mjs
import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const ts = require("typescript")
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const { outputText } = ts.transpileModule(
  fs.readFileSync(path.join(root, "lib/commerce/externalListingRemoval.ts"), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
)
const compiled = { exports: {} }
new Function("module", "exports", "require", outputText)(compiled, compiled.exports, require)
const { takedownBlockedReason, takedownChanges, takedownFilter } = compiled.exports

const verifiedOrder = { eventEndsAt: new Date("2027-01-02T03:00:00Z") }

test("a listing on sale can be taken down", () => {
  assert.equal(takedownBlockedReason({ status: "active" }, null), null)
})

test("a reserved listing can be taken down only when a late payment is refunded", () => {
  const reserved = { status: "reserved", reservedOrderId: "order-1" }
  assert.equal(takedownBlockedReason(reserved, verifiedOrder), null)
  assert.equal(takedownBlockedReason(reserved, { eventEndsAt: null }), "checkout_in_progress")
  assert.equal(takedownBlockedReason(reserved, null), "checkout_in_progress")
  assert.equal(takedownBlockedReason({ status: "reserved", reservedOrderId: null }, verifiedOrder), "checkout_in_progress")
})

test("sold and closed listings are never changed", () => {
  assert.equal(takedownBlockedReason({ status: "sold" }, verifiedOrder), "listing_already_sold")
  for (const status of ["pending_review", "rejected", "cancelled", "removed"]) {
    assert.equal(takedownBlockedReason({ status }, null), "listing_not_on_sale")
  }
})

test("the update only matches the state that was checked", () => {
  assert.deepEqual(takedownFilter("l1", { status: "active" }), { _id: "l1", status: "active", reservedOrderId: null })
  assert.deepEqual(
    takedownFilter("l1", { status: "reserved", reservedOrderId: "o1" }),
    { _id: "l1", status: "reserved", reservedOrderId: "o1" },
  )
})

test("records who took it down, when and why, and releases the reservation", () => {
  const now = new Date()
  assert.deepEqual(takedownChanges("admin-1", "Fake proof", now), {
    status: "removed",
    reservedOrderId: null,
    removal: { reason: "Fake proof", removedAt: now, removedBy: "admin-1" },
  })
})
