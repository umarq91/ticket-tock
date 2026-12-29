// scripts/test-resale-price-drops.mjs
//
// TockTrade listings use the promoters' pricing strategies
// (lib/pricing/planResalePriceDrop.ts on top of buildPriceDropStrategy):
// the same schedules, ending at the buyers' cut-off, never below the floor.
// Run: npm run test:resale-price-drops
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

const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "resale-price-drops-"))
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

const {
  planResalePriceDrop,
  resalePriceDropEndAt,
} = load("lib/pricing/planResalePriceDrop.ts")
const { buildPriceDropStrategy } = load("lib/pricing/buildPriceDropStrategy.ts")
const { calculateNextPrice } = load("lib/pricing/calculateNextPrice.ts")

const HOUR = 60 * 60 * 1000
const now = new Date("2026-12-05T12:00:00Z")
const eventStartsAt = new Date("2026-12-07T00:00:00Z") // 36 h later

describe("planResalePriceDrop", () => {
  test("Fixed Price makes no schedule", () => {
    const plan = planResalePriceDrop({
      kind: "tickettock",
      pricingStrategy: "fixed_price",
      originalPrice: 40000,
      minimumPrice: 40000,
      eventStartsAt,
      now,
    })
    assert.deepEqual(plan, { ok: true, schedule: null })
  })

  for (const strategy of ["gentle_glide", "big_steps", "final_rush"]) {
    test(`${strategy} is exactly the promoters' schedule, listing to event start`, () => {
      const plan = planResalePriceDrop({
        kind: "tickettock",
        pricingStrategy: strategy,
        originalPrice: 40000,
        minimumPrice: 24000,
        eventStartsAt,
        now,
      })
      assert.equal(plan.ok, true)
      const promoter = buildPriceDropStrategy({
        strategy,
        originalPrice: 40000,
        minimumPrice: 24000,
        startAt: now,
        endAt: eventStartsAt,
      })
      assert.equal(plan.schedule.dropValue, promoter.dropValue)
      assert.equal(plan.schedule.intervalMinutes, promoter.intervalMinutes)
      assert.equal(plan.schedule.maximumDrops, promoter.maximumDrops)
      assert.equal(plan.schedule.endAt.getTime(), eventStartsAt.getTime())
      assert.equal(
        plan.schedule.nextDropAt.getTime(),
        now.getTime() + promoter.intervalMinutes * 60000,
      )
      // Applying every drop lands on the floor, never below.
      let price = 40000
      for (let index = 0; index < promoter.maximumDrops; index += 1) {
        price = calculateNextPrice({
          currentPrice: price,
          minimumPrice: 24000,
          dropType: promoter.dropType,
          dropValue: promoter.dropValue,
        })
      }
      assert.equal(price, 24000)
    })
  }

  test("other-app QR tickets drop until the start, transfers until 1 hour before", () => {
    assert.equal(
      resalePriceDropEndAt("other_app", eventStartsAt, "bearer_qr").getTime(),
      eventStartsAt.getTime(),
    )
    assert.equal(
      resalePriceDropEndAt("other_app", eventStartsAt, "platform_transfer").getTime(),
      eventStartsAt.getTime() - 1 * HOUR,
    )
    for (const [deliveryMethod, cutoff] of [["bearer_qr", 0], ["platform_transfer", HOUR]]) {
      const plan = planResalePriceDrop({
        kind: "other_app",
        deliveryMethod,
        pricingStrategy: "big_steps",
        originalPrice: 30000,
        minimumPrice: 20000,
        eventStartsAt,
        now,
      })
      assert.equal(plan.schedule.endAt.getTime(), eventStartsAt.getTime() - cutoff)
    }
  })

  test("refuses a floor that isn't below the price", () => {
    for (const minimumPrice of [40000, 41000, 0]) {
      const plan = planResalePriceDrop({
        kind: "tickettock",
        pricingStrategy: "gentle_glide",
        originalPrice: 40000,
        minimumPrice,
        eventStartsAt,
        now,
      })
      assert.equal(plan.error, "price_drop_range_required")
    }
  })

  test("refuses when the drops would have under 2 hours", () => {
    const soon = new Date(now.getTime() + 2.5 * HOUR)
    const transfer = planResalePriceDrop({
      kind: "other_app",
      deliveryMethod: "platform_transfer",
      pricingStrategy: "final_rush",
      originalPrice: 40000,
      minimumPrice: 20000,
      eventStartsAt: soon,
      now,
    })
    assert.equal(transfer.error, "price_drop_too_close_to_event")

    // A QR ticket drops until the start, so it still has 2.5 hours.
    const qr = planResalePriceDrop({
      kind: "other_app",
      deliveryMethod: "bearer_qr",
      pricingStrategy: "final_rush",
      originalPrice: 40000,
      minimumPrice: 20000,
      eventStartsAt: soon,
      now,
    })
    assert.equal(qr.ok, true)
    assert.equal(qr.schedule.endAt.getTime(), soon.getTime())
  })
})
