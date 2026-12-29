// scripts/test-minimum-price-rule.mjs
//
// Price drops never take a ticket to free or close to it: the lowest price
// is at least 10% of the starting price and never below about US$1
// (MXN 20). Run: npm run test:minimum-price-rule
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

const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "minimum-price-rule-"))
after(() => fs.rmSync(outputDir, { recursive: true, force: true }))

const source = fs.readFileSync(
  path.join(projectRoot, "lib/pricing/minimumPriceRule.ts"),
  "utf8",
)
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
})
const outputFile = path.join(outputDir, "minimumPriceRule.js")
fs.writeFileSync(outputFile, outputText)

const { lowestAllowedMinimumPrice } = require(outputFile)

describe("lowest allowed minimum price", () => {
  test("MXN 5,000 ticket: at least MXN 500 (10%)", () => {
    assert.equal(lowestAllowedMinimumPrice(5_000, "MXN"), 500)
  })

  test("MXN 100 ticket: at least MXN 20 (the MXN minimum beats 10%)", () => {
    assert.equal(lowestAllowedMinimumPrice(100, "MXN"), 20)
  })

  test("MXN 12,345 ticket: 10% rounds up to a whole peso", () => {
    assert.equal(lowestAllowedMinimumPrice(12_345, "MXN"), 1_235)
  })

  test("USD 15 ticket: at least USD 2 (10% rounded up)", () => {
    assert.equal(lowestAllowedMinimumPrice(15, "USD"), 2)
  })

  test("USD 5 ticket: at least USD 1", () => {
    assert.equal(lowestAllowedMinimumPrice(5, "USD"), 1)
  })

  test("MXN 100 ticket: at least MXN 20", () => {
    assert.equal(lowestAllowedMinimumPrice(100, "MXN"), 20)
  })
})
