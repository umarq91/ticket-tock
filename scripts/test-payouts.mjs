// scripts/test-payouts.mjs
//
// Tests for how producers and TockMission referrers are paid: which route a
// country uses (Global Payouts > Stripe Connect), and that closed countries
// have none.
// Run: npm run test:payouts
//
// Same approach as test-tockmission.mjs: Node's built-in test runner and
// the project's own TypeScript package. The pure payout files are compiled
// to a temporary folder and loaded directly. No network access, database
// or credentials are needed.

import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import os from "node:os"
import path from "node:path"
import { after, beforeEach, describe, test } from "node:test"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const ts = require("typescript")

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
)

const outputDir = fs.mkdtempSync(
  path.join(os.tmpdir(), "payouts-"),
)

const sources = {
  payoutCurrencies: "lib/commerce/payoutCurrencies.ts",
}

for (const [name, file] of Object.entries(sources)) {
  const { outputText } = ts.transpileModule(
    fs.readFileSync(path.join(projectRoot, file), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    },
  )

  fs.writeFileSync(path.join(outputDir, `${name}.js`), outputText)
}

after(() => {
  fs.rmSync(outputDir, { recursive: true, force: true })
})

const { getPayoutRoute, getPayableCurrencies, getPayoutCountryOptions } =
  require(path.join(outputDir, "payoutCurrencies.js"))

const ENV_KEYS = ["DEPLOY_ENV", "MANUAL_PAYOUT_COUNTRIES", "GLOBAL_PAYOUTS_COUNTRIES"]
const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]))

function setEnv(values) {
  for (const key of ENV_KEYS) {
    if (values[key] === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = values[key]
    }
  }
}

beforeEach(() => setEnv({}))
after(() => setEnv(savedEnv))

describe("payout route", () => {
  test("nothing set: Mexico is paid in pesos through Stripe Connect", () => {
    assert.equal(getPayoutRoute("MX"), "connect")
    assert.equal(getPayoutRoute("mx"), "connect")
    assert.deepEqual(getPayableCurrencies("MX"), ["MXN"])
  })

  test("Chile can't be paid by any route, whatever is switched on", () => {
    setEnv({ DEPLOY_ENV: "staging", MANUAL_PAYOUT_COUNTRIES: "CL", GLOBAL_PAYOUTS_COUNTRIES: "MX,CL" })
    assert.equal(getPayoutRoute("CL"), null)
    assert.deepEqual(getPayableCurrencies("CL"), [])
    assert.equal(getPayoutCountryOptions().some((option) => option.code === "CL"), false)
  })

  test("Global Payouts beats Connect once a country is listed", () => {
    setEnv({ GLOBAL_PAYOUTS_COUNTRIES: "MX,PE" })
    assert.equal(getPayoutRoute("MX"), "global_payouts")
    assert.deepEqual(getPayableCurrencies("MX"), ["MXN"])
    assert.equal(getPayoutRoute("PE"), "global_payouts")
    assert.equal(getPayoutRoute("US"), "connect")
    assert.equal(getPayoutRoute("ZZ"), null)
  })

  test("country options list each country once, with its route, Mexico first", () => {
    setEnv({ GLOBAL_PAYOUTS_COUNTRIES: "MX" })
    const options = getPayoutCountryOptions()
    const codes = options.map((option) => option.code)
    assert.equal(new Set(codes).size, codes.length)
    assert.deepEqual(options[0], { code: "MX", currencies: ["MXN"], route: "global_payouts" })
    assert.equal(options.find((option) => option.code === "US").route, "connect")
  })
})
