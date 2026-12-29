// scripts/test-resale-fees.mjs
//
// Tests for the TockTrade fees (lib/commerce/resaleRules.ts): the seller pays
// a 5% secure-sale fee out of their payout, and the buyer pays an 11% service
// charge on top. Follows one sale through the same steps the server runs:
// listing, checkout reservation and Stripe fulfilment.
// Run: npm run test:resale-fees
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

const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "resale-fees-"))
after(() => fs.rmSync(outputDir, { recursive: true, force: true }))

// Compiles one file; "@/..." imports point at files compiled earlier.
function load(relativePath) {
  const source = fs
    .readFileSync(path.join(projectRoot, relativePath), "utf8")
    .replace(/from "@\/lib\/[\w/]*\/(\w+)"/g, 'from "./$1.js"')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  })
  const compiled = path.join(outputDir, path.basename(relativePath).replace(/\.ts$/, ".js"))
  fs.writeFileSync(compiled, outputText)
  return require(compiled)
}

load("lib/events/salesWindow.ts")

const {
  RESALE_SELLER_FEE_RATE_BPS,
  RESALE_BUYER_FEE_RATE_BPS,
  calculateResaleFees,
} = load("lib/commerce/resaleRules.ts")

const { toMinorUnits, toMajorUnits } = load("lib/pricing/currencyUnits.ts")

describe("TockTrade fee rates", () => {
  test("seller pays 5%, buyer pays 11%", () => {
    assert.equal(RESALE_SELLER_FEE_RATE_BPS, 500)
    assert.equal(RESALE_BUYER_FEE_RATE_BPS, 1100)
  })
})

describe("a $1,000 ticket resold end to end", () => {
  for (const currency of ["USD", "CLP"]) {
    test(`${currency}: buyer pays 1,110, seller receives 950`, () => {
      // 1. Listing (app/api/resale/listings/route.ts): the seller types 1,000.
      const listingPrice = toMinorUnits(1000, currency)
      const listing = {
        currentPrice: listingPrice,
        resaleCommissionRateBps: RESALE_SELLER_FEE_RATE_BPS,
        customerServiceFeeRateBps: RESALE_BUYER_FEE_RATE_BPS,
        ...calculateResaleFees(listingPrice),
      }
      assert.equal(toMajorUnits(listing.sellerFee, currency), 50)
      assert.equal(toMajorUnits(listing.buyerFee, currency), 110)

      // 2. Checkout (app/api/resale/listings/[listingId]/reserve/route.ts):
      // fees come from the rates stored on the listing.
      const ticketPrice = listing.currentPrice
      const resaleCommission = Math.round(
        ticketPrice * (listing.resaleCommissionRateBps / 10000),
      )
      const customerServiceFee = Math.round(
        ticketPrice * (listing.customerServiceFeeRateBps / 10000),
      )
      const total = ticketPrice + customerServiceFee
      assert.equal(toMajorUnits(total, currency), 1110)

      // 3. Fulfilment (lib/commerce/fulfillResaleOrder.ts): the seller gets
      // the ticket price minus the seller fee, nothing else deducted.
      const sellerProceeds = ticketPrice - resaleCommission
      assert.equal(toMajorUnits(sellerProceeds, currency), 950)
      assert.equal(sellerProceeds, listing.sellerProceeds)

      // The seller fee never reaches the buyer's total.
      assert.equal(total, listing.buyerTotal)
      assert.equal(total - sellerProceeds, resaleCommission + customerServiceFee)
    })
  }
})

describe("rounding", () => {
  test("fees round to the nearest whole minor unit", () => {
    // CLP 1,010: 5% = 50.5 → 51, 11% = 111.1 → 111.
    assert.deepEqual(calculateResaleFees(1010), {
      sellerFee: 51,
      buyerFee: 111,
      sellerProceeds: 959,
      buyerTotal: 1121,
    })
  })
})
