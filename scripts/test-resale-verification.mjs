// No DB, credentials or network needed. Run: node --test scripts/test-resale-verification.mjs
import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import os from "node:os"
import path from "node:path"
import { after, test } from "node:test"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const ts = require("typescript")
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const out = fs.mkdtempSync(path.join(os.tmpdir(), "resale-review-"))
after(() => fs.rmSync(out, { recursive: true, force: true }))

function compile(relative, output) {
  const source = fs.readFileSync(path.join(root, relative), "utf8")
    .replace('from "@/lib/features"', 'from "./features.cjs"')
    .replace('from "@/lib/commerce/resaleRules"', 'from "./rules.cjs"')
    .replace('from "@/lib/events/salesWindow"', 'from "./salesWindow.cjs"')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  fs.writeFileSync(path.join(out, output), outputText)
}
compile("lib/events/salesWindow.ts", "salesWindow.cjs")
compile("lib/commerce/resaleRules.ts", "rules.cjs")
compile("lib/features.ts", "features.cjs")
compile("lib/commerce/externalResaleVerification.ts", "verification.cjs")

function load(primaryEnabled) {
  const envValue = process.env.NEXT_PUBLIC_PRIMARY_TICKETING_ENABLED
  process.env.NEXT_PUBLIC_PRIMARY_TICKETING_ENABLED = primaryEnabled ? "true" : "false"
  for (const filename of ["features.cjs", "verification.cjs"]) delete require.cache[require.resolve(path.join(out, filename))]
  try { return require(path.join(out, "verification.cjs")) }
  finally {
    if (envValue === undefined) delete process.env.NEXT_PUBLIC_PRIMARY_TICKETING_ENABLED
    else process.env.NEXT_PUBLIC_PRIMARY_TICKETING_ENABLED = envValue
  }
}

test("resale-only public feed and atomic checkout require reviewed Ticketmaster transfer and verified end", () => {
  assert.deepEqual(load(false).approvedExternalListingFilter(), {
    platform: "ticketmaster",
    deliveryMethod: "platform_transfer",
    "verification.status": "approved",
    "event.endsAt": { $type: "date" },
    "event.countryCode": { $in: ["MX"] },
  })
})

test("explicit legacy mode has no new approval constraints", () => {
  assert.deepEqual(load(true).approvedExternalListingFilter(), {})
})

const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jKmoAAAAASUVORK5CYII="

test("private evidence accepts supported image data URL with correct file signature", () => {
  const { parseReviewEvidence } = load(false)
  const result = parseReviewEvidence(png)
  assert.equal(result.mime, "image/png")
  assert.ok(result.bytes.length > 24)
})

test("evidence rejects SVG, malformed base64, mismatched MIME and oversized uploads", () => {
  const { parseReviewEvidence, MAX_EVIDENCE_BYTES } = load(false)
  assert.equal(parseReviewEvidence("data:image/svg+xml;base64,PHN2Zy8+"), null)
  assert.equal(parseReviewEvidence("data:image/png;base64,abc"), null)
  assert.equal(parseReviewEvidence(png.replace("image/png", "image/jpeg")), null)
  assert.equal(parseReviewEvidence("data:image/png;base64," + Buffer.alloc(MAX_EVIDENCE_BYTES + 1).toString("base64")), null)
})
