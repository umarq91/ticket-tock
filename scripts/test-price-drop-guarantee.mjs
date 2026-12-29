// scripts/test-price-drop-guarantee.mjs
//
// The price-drop guarantee: how much TockCredit each drop adds, and how
// many drops a ticket type has left (the "drops left" line).
//
// Run: npm run test:price-drop-guarantee
//
// Node's built-in test runner and the project's own TypeScript package.
// No network, database or credentials.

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

const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "price-drop-guarantee-"))
after(() => fs.rmSync(outputDir, { recursive: true, force: true }))

// Compiles a module and the project modules it imports (@/...) into one
// folder, so relative requires resolve.
const compiled = new Set()
function compile(relativePath) {
  if (compiled.has(relativePath)) return
  compiled.add(relativePath)
  const source = fs.readFileSync(path.join(projectRoot, relativePath), "utf8")
  const rewritten = source.replace(
    /from "@\/([^"]+)"/g,
    (_match, target) => {
      compile(`${target}.ts`)
      return `from "./${target.replace(/\//g, "__")}"`
    },
  )
  const { outputText } = ts.transpileModule(rewritten, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  })
  const name = relativePath.replace(/\.ts$/, "").replace(/\//g, "__")
  fs.writeFileSync(path.join(outputDir, `${name}.js`), outputText)
}

function load(relativePath) {
  compile(relativePath)
  return require(
    path.join(outputDir, `${relativePath.replace(/\.ts$/, "").replace(/\//g, "__")}.js`),
  )
}

const { creditToAdd, countDropsLeft, projectRemainingDrops, serviceFeePerTicket, creditUnlocksAt } = load("lib/pricing/priceDropGuaranteeRules.ts")

const MINUTE = 60 * 1000
const now = new Date("2026-12-04T12:00:00Z")

describe("credit for a price drop", () => {
  test("first drop pays the difference", () => {
    assert.equal(creditToAdd({ paidPrice: 24000, newPrice: 23400, alreadyCredited: 0, cap: 2640 }), 600)
  })

  test("a second drop pays only the new part", () => {
    assert.equal(creditToAdd({ paidPrice: 24000, newPrice: 22800, alreadyCredited: 600, cap: 2640 }), 600)
  })

  test("running the same drop again pays nothing", () => {
    assert.equal(creditToAdd({ paidPrice: 24000, newPrice: 22800, alreadyCredited: 1200, cap: 2640 }), 0)
  })

  test("a ticket bought at or below the new price earns nothing", () => {
    assert.equal(creditToAdd({ paidPrice: 22800, newPrice: 22800, alreadyCredited: 0, cap: 2640 }), 0)
    assert.equal(creditToAdd({ paidPrice: 20000, newPrice: 22800, alreadyCredited: 0, cap: 2640 }), 0)
  })
})

describe("capped at the service fee", () => {
  test("a big drop pays back at most the service fee", () => {
    // Paid 20,000 + 2,200 fee; the price falls to 12,000.
    assert.equal(creditToAdd({ paidPrice: 20000, newPrice: 12000, alreadyCredited: 0, cap: 2200 }), 2200)
  })

  test("drops add up only to the cap", () => {
    assert.equal(creditToAdd({ paidPrice: 20000, newPrice: 19000, alreadyCredited: 0, cap: 2200 }), 1000)
    assert.equal(creditToAdd({ paidPrice: 20000, newPrice: 18000, alreadyCredited: 1000, cap: 2200 }), 1000)
    assert.equal(creditToAdd({ paidPrice: 20000, newPrice: 17000, alreadyCredited: 2000, cap: 2200 }), 200)
    assert.equal(creditToAdd({ paidPrice: 20000, newPrice: 12000, alreadyCredited: 2200, cap: 2200 }), 0)
  })

  test("no fee paid means no credit", () => {
    assert.equal(creditToAdd({ paidPrice: 20000, newPrice: 12000, alreadyCredited: 0, cap: 0 }), 0)
  })

  test("the self-dealing example earns no more than the fee", () => {
    // Friends buy at 100,000 (11,000 fee), the price drops to 1,000.
    assert.equal(creditToAdd({ paidPrice: 100000, newPrice: 1000, alreadyCredited: 0, cap: 11000 }), 11000)
  })

  test("fee per ticket comes from the order line, rounded down", () => {
    assert.equal(serviceFeePerTicket({ lineServiceFee: 6600, quantity: 3, unitPrice: 20000, feeRateBps: 1100 }), 2200)
    assert.equal(serviceFeePerTicket({ lineServiceFee: 1001, quantity: 2, unitPrice: 4550, feeRateBps: 1100 }), 500)
  })

  test("an order line without a fee amount falls back to the rate", () => {
    assert.equal(serviceFeePerTicket({ unitPrice: 20000, feeRateBps: 1100 }), 2200)
    assert.equal(serviceFeePerTicket({ unitPrice: 20000 }), 0)
  })
})

describe("credit unlocks after the event", () => {
  test("at the event's end", () => {
    const startsAt = new Date("2026-12-10T23:00:00Z")
    const endsAt = new Date("2026-12-11T04:00:00Z")
    assert.equal(creditUnlocksAt({ startsAt, endsAt }).getTime(), endsAt.getTime())
  })

  test("at its start when no end is set", () => {
    const startsAt = new Date("2026-12-10T23:00:00Z")
    assert.equal(creditUnlocksAt({ startsAt, endsAt: null }).getTime(), startsAt.getTime())
  })
})

describe("drops left", () => {
  const base = {
    currentPrice: 24000,
    minimumPrice: 22800,
    dropType: "fixed",
    dropValue: 600,
    trigger: "time",
    nextDropAt: new Date(now.getTime() + 60 * MINUTE),
    intervalMinutes: 60,
    endAt: new Date(now.getTime() + 48 * 60 * MINUTE),
    maximumDrops: null,
    totalDropsApplied: 0,
  }

  test("stops at the floor", () => {
    assert.equal(countDropsLeft(base), 2)
  })

  test("a big last step lands on the floor and counts once", () => {
    assert.equal(countDropsLeft({ ...base, dropValue: 1000 }), 2)
  })

  test("already at the floor: none left", () => {
    assert.equal(countDropsLeft({ ...base, currentPrice: 22800 }), 0)
  })

  test("the schedule's end cuts it short", () => {
    assert.equal(
      countDropsLeft({
        ...base,
        dropValue: 100,
        endAt: new Date(now.getTime() + 3 * 60 * MINUTE),
      }),
      3,
    )
  })

  test("maximum drops cuts it short", () => {
    assert.equal(countDropsLeft({ ...base, dropValue: 100, maximumDrops: 5, totalDropsApplied: 4 }), 1)
  })

  test("inventory schedules ignore time and count to the floor", () => {
    assert.equal(
      countDropsLeft({ ...base, trigger: "inventory", nextDropAt: null, intervalMinutes: null }),
      2,
    )
  })

  test("percentage drops", () => {
    assert.equal(
      countDropsLeft({ ...base, dropType: "percentage", dropValue: 10, minimumPrice: 19000 }),
      3,
    )
  })

  test("floor of 0 but the schedule ends after one drop: lowest is one drop down", () => {
    const result = projectRemainingDrops({
      ...base,
      minimumPrice: 0,
      endAt: new Date(now.getTime() + 90 * MINUTE),
    })
    assert.deepEqual(result, { dropsLeft: 1, lowestPrice: 23400 })
  })

  test("lowest is the floor when the floor comes first", () => {
    assert.deepEqual(projectRemainingDrops(base), { dropsLeft: 2, lowestPrice: 22800 })
  })
})

const {
  creditExpiresAt,
  allocateCredit,
  creditShareOfRefund,
  creditToApply,
  returnToAllocations,
} = load("lib/pricing/tockCreditRules.ts")

describe("spending TockCredit", () => {
  test("credit lasts 12 months from when it was earned", () => {
    assert.equal(
      creditExpiresAt(new Date("2026-12-07T15:00:00Z")).toISOString(),
      "2027-12-07T15:00:00.000Z",
    )
  })

  const credits = [
    { creditId: "b", remaining: 1000, expiresAt: new Date("2027-06-01T00:00:00Z") },
    { creditId: "a", remaining: 2530, expiresAt: new Date("2027-03-01T00:00:00Z") },
    { creditId: "c", remaining: 0, expiresAt: new Date("2027-01-01T00:00:00Z") },
  ]

  test("uses the credit that expires soonest first", () => {
    assert.deepEqual(allocateCredit(credits, 3000), [
      { creditId: "a", amount: 2530 },
      { creditId: "b", amount: 470 },
    ])
  })

  test("never uses more than is available", () => {
    assert.deepEqual(allocateCredit(credits, 99999), [
      { creditId: "a", amount: 2530 },
      { creditId: "b", amount: 1000 },
    ])
  })

  test("nothing to pay uses nothing", () => {
    assert.deepEqual(allocateCredit(credits, 0), [])
  })

  test("a refund of half the order returns half the credit", () => {
    assert.equal(
      creditShareOfRefund({ orderTotal: 20000, creditApplied: 2000, creditAlreadyReturned: 0, refundAmount: 10000, amountAlreadyRefunded: 0 }),
      1000,
    )
  })

  test("the refund that completes the order returns all credit still out", () => {
    assert.equal(
      creditShareOfRefund({ orderTotal: 20001, creditApplied: 2001, creditAlreadyReturned: 1000, refundAmount: 10001, amountAlreadyRefunded: 10000 }),
      1001,
    )
  })

  test("an order paid fully with credit returns it all as credit", () => {
    assert.equal(
      creditShareOfRefund({ orderTotal: 2220, creditApplied: 2220, creditAlreadyReturned: 0, refundAmount: 2220, amountAlreadyRefunded: 0 }),
      2220,
    )
  })

  test("an order without credit returns no credit", () => {
    assert.equal(
      creditShareOfRefund({ orderTotal: 20000, creditApplied: 0, creditAlreadyReturned: 0, refundAmount: 20000, amountAlreadyRefunded: 0 }),
      0,
    )
  })

  test("credit goes back to the credits it came from", () => {
    const result = returnToAllocations(
      [
        { creditId: "a", amount: 2530, returned: 0 },
        { creditId: "b", amount: 470, returned: 0 },
      ],
      2800,
    )
    assert.equal(result.returned, 2800)
    assert.deepEqual(result.allocations.map((a) => a.returned), [2530, 270])
  })

  test("never returns more than was spent", () => {
    const result = returnToAllocations([{ creditId: "a", amount: 500, returned: 400 }], 300)
    assert.equal(result.returned, 100)
  })

  test("credit that pays the whole order is all used", () => {
    assert.equal(creditToApply({ orderTotal: 2220, available: 5000, currency: "CLP" }), 2220)
  })

  test("part credit leaves the card at least Stripe's minimum", () => {
    assert.equal(creditToApply({ orderTotal: 10000, available: 9500, currency: "CLP" }), 9000)
    assert.equal(creditToApply({ orderTotal: 10000, available: 3000, currency: "CLP" }), 3000)
  })

  test("an order below the card minimum uses credit only if it pays it all", () => {
    assert.equal(creditToApply({ orderTotal: 800, available: 500, currency: "CLP" }), 0)
  })
})
