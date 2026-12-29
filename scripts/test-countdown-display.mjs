// scripts/test-countdown-display.mjs
//
// The calm price-drop countdown: a date when the drop is more than 2 days
// away, hours and minutes from 2 days to 1 hour, a live mm:ss in the last
// hour, and how full Tock's ring is.
// Run: npm run test:countdown-display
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

const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "countdown-display-"))
after(() => fs.rmSync(outputDir, { recursive: true, force: true }))

const source = fs.readFileSync(
  path.join(projectRoot, "lib/events/countdownDisplay.ts"),
  "utf8",
)
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
})
const outputFile = path.join(outputDir, "countdownDisplay.js")
fs.writeFileSync(outputFile, outputText)

const {
  countdownStage,
  hoursAndMinutes,
  minutesAndSeconds,
  countdownProgress,
} = require(outputFile)

const HOUR = 3600
const DAY = 86_400

describe("countdown stage", () => {
  test("5 days, 13 hours and 8 minutes out shows a calm date", () => {
    assert.equal(countdownStage(5 * DAY + 13 * HOUR + 8 * 60), "date")
  })

  test("exactly 2 days out switches to hours and minutes", () => {
    assert.equal(countdownStage(2 * DAY + 1), "date")
    assert.equal(countdownStage(2 * DAY), "hours")
  })

  test("13 hours out shows hours and minutes", () => {
    assert.equal(countdownStage(13 * HOUR + 43 * 60), "hours")
  })

  test("the last hour counts live", () => {
    assert.equal(countdownStage(HOUR), "hours")
    assert.equal(countdownStage(HOUR - 1), "live")
    assert.equal(countdownStage(8 * 60), "live")
    assert.equal(countdownStage(0), "live")
  })
})

describe("time text", () => {
  test("hours and minutes round down", () => {
    assert.deepEqual(hoursAndMinutes(13 * HOUR + 43 * 60 + 59), { hours: 13, minutes: 43 })
    assert.deepEqual(hoursAndMinutes(47 * HOUR + 59 * 60), { hours: 47, minutes: 59 })
  })

  test("mm:ss in the last hour", () => {
    assert.equal(minutesAndSeconds(7 * 60 + 40), "07:40")
    assert.equal(minutesAndSeconds(HOUR - 1), "59:59")
    assert.equal(minutesAndSeconds(-5), "00:00")
  })
})

describe("Tock's ring", () => {
  test("fills from the last drop to the next one", () => {
    assert.equal(countdownProgress(0, 1000, 0), 0)
    assert.equal(countdownProgress(0, 1000, 250), 0.25)
    assert.equal(countdownProgress(0, 1000, 5000), 1)
  })

  test("stays empty when the start is unknown or wrong", () => {
    assert.equal(countdownProgress(null, 1000, 500), null)
    assert.equal(countdownProgress(Number.NaN, 1000, 500), null)
    assert.equal(countdownProgress(2000, 1000, 500), null)
  })
})
