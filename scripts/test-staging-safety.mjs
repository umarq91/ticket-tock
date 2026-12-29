// scripts/test-staging-safety.mjs
//
// Tests for the staging safeguards (DEPLOY_ENV=staging).
// Run: npm run test:staging-safety
//
// Uses only Node's built-in test runner and the project's own TypeScript
// package: each source file is compiled to a temporary folder and loaded with
// its outside services (database, Next.js runtime) replaced by stand-ins.
// No network access, database or credentials are needed.

import assert from "node:assert/strict"
import fs from "node:fs"
import Module, { createRequire } from "node:module"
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
  path.join(os.tmpdir(), "staging-safety-"),
)

const sources = {
  environment: "lib/deployment/environment.ts",
  backgroundJobGuard: "lib/deployment/backgroundJobGuard.ts",
  supportEmailRecipients: "lib/support/supportEmailRecipients.ts",
  nextConfig: "next.config.ts",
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

// ---- stand-ins for outside services ---------------------------------------

const database = {
  calls: 0,
  marker: null,
  fail: false,
}

const environmentPath = path.join(outputDir, "environment.js")

const originalResolve = Module._resolveFilename
Module._resolveFilename = function resolve(request, ...rest) {
  if (
    request === "./environment" ||
    request === "@/lib/deployment/environment"
  ) {
    return environmentPath
  }

  return originalResolve.call(this, request, ...rest)
}

const originalLoad = Module._load
Module._load = function load(request, ...rest) {
  if (request === "server-only") {
    return {}
  }

  if (request === "next/server") {
    return {
      NextResponse: {
        json: (body, init) => ({ body, status: init?.status ?? 200 }),
      },
    }
  }

  if (request === "next-intl/plugin") {
    return { __esModule: true, default: () => config => config }
  }

  if (request === "@/lib/dbConnect") {
    return {
      dbConnect: async () => {
        database.calls += 1

        if (database.fail) {
          throw new Error("connection failed")
        }

        return {
          connection: {
            db: {
              collection: () => ({
                findOne: async () => database.marker,
              }),
            },
          },
        }
      },
    }
  }

  return originalLoad.call(this, request, ...rest)
}

function load(name) {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(outputDir)) {
      delete require.cache[key]
    }
  }

  return require(path.join(outputDir, `${name}.js`))
}

// ---- settings -------------------------------------------------------------

const MANAGED_SETTINGS = [
  "DEPLOY_ENV",
  "STRIPE_SECRET_KEY",
  "MONGODB_DB_NAME",
  "APP_URL",
  "NEXT_PUBLIC_APP_URL",
  "AUTH_URL",
  "STAGING_EMAIL_ALLOWLIST",
  "SUPPORT_NOTIFICATION_EMAILS",
]

// Dummy values only. None of these are real credentials or reachable services.
const LIVE_LIKE = {
  STRIPE_SECRET_KEY: "sk_live_dummy_not_a_real_key",
  MONGODB_DB_NAME: "tickettock",
  APP_URL: "https://www.tickettock.app",
  NEXT_PUBLIC_APP_URL: "https://tickettock.app",
  AUTH_URL: "https://www.tickettock.app",
}

const GOOD_STAGING = {
  DEPLOY_ENV: "staging",
  STRIPE_SECRET_KEY: "sk_test_dummy_not_a_real_key",
  MONGODB_DB_NAME: "tickettock_staging",
  APP_URL: "https://staging.tickettock.app",
  NEXT_PUBLIC_APP_URL: "https://staging.tickettock.app",
  AUTH_URL: "https://staging.tickettock.app",
}

const savedSettings = Object.fromEntries(
  MANAGED_SETTINGS.map(name => [name, process.env[name]]),
)

function applySettings(settings) {
  for (const name of MANAGED_SETTINGS) {
    delete process.env[name]
  }

  Object.assign(process.env, settings)
}

after(() => {
  for (const [name, value] of Object.entries(savedSettings)) {
    if (value === undefined) {
      delete process.env[name]
    } else {
      process.env[name] = value
    }
  }
})

// Keep expected warnings from the code under test out of the test output.
console.warn = () => {}
console.error = () => {}

beforeEach(() => {
  database.calls = 0
  database.marker = null
  database.fail = false
})

// ---- tests ----------------------------------------------------------------

describe("build-time check (next.config.ts)", () => {
  test("live settings build normally with no extra headers", async () => {
    applySettings(LIVE_LIKE)
    const config = load("nextConfig").default
    assert.deepEqual(await config.headers(), [])
  })

  test("DEPLOY_ENV=production behaves like live", () => {
    applySettings({ ...LIVE_LIKE, DEPLOY_ENV: "production" })
    assert.doesNotThrow(() => load("nextConfig"))
  })

  test("staging with a live Stripe secret key fails", () => {
    applySettings({ ...GOOD_STAGING, STRIPE_SECRET_KEY: "sk_live_dummy" })
    assert.throws(() => load("nextConfig"), /STRIPE_SECRET_KEY is a live/)
  })

  test("staging with a live restricted key fails", () => {
    applySettings({ ...GOOD_STAGING, STRIPE_SECRET_KEY: "rk_live_dummy" })
    assert.throws(() => load("nextConfig"), /live Stripe key/)
  })

  test("staging with a non-staging database name fails", () => {
    applySettings({ ...GOOD_STAGING, MONGODB_DB_NAME: "tickettock" })
    assert.throws(() => load("nextConfig"), /MONGODB_DB_NAME must contain/)
  })

  test("staging with no database name fails", () => {
    const settings = { ...GOOD_STAGING }
    delete settings.MONGODB_DB_NAME
    applySettings(settings)
    assert.throws(() => load("nextConfig"), /MONGODB_DB_NAME/)
  })

  test("staging pointing at the live site fails", () => {
    applySettings({ ...GOOD_STAGING, AUTH_URL: "https://www.tickettock.app/" })
    assert.throws(() => load("nextConfig"), /AUTH_URL points at the live site/)
  })

  test("staging with every live setting lists all five problems", () => {
    applySettings({ ...LIVE_LIKE, DEPLOY_ENV: "staging" })
    assert.throws(
      () => load("nextConfig"),
      error => (error.message.match(/^- /gm) ?? []).length === 5,
    )
  })

  test("a typo in DEPLOY_ENV fails", () => {
    applySettings({ ...GOOD_STAGING, DEPLOY_ENV: "stagging" })
    assert.throws(() => load("nextConfig"), /DEPLOY_ENV must be/)
  })

  test("good staging builds and adds noindex and environment headers", async () => {
    applySettings({ ...GOOD_STAGING, DEPLOY_ENV: " STAGING " })
    const [rule] = await load("nextConfig").default.headers()
    const headers = Object.fromEntries(
      rule.headers.map(header => [header.key, header.value]),
    )
    assert.equal(rule.source, "/:path*")
    assert.match(headers["X-Robots-Tag"], /noindex/)
    assert.equal(headers["X-TicketTock-Environment"], "staging")
  })

  test("build-time rules match the runtime rules in environment.ts", () => {
    for (const settings of [
      LIVE_LIKE,
      GOOD_STAGING,
      { ...LIVE_LIKE, DEPLOY_ENV: "staging" },
      { ...GOOD_STAGING, STRIPE_SECRET_KEY: "rk_live_dummy" },
      { ...GOOD_STAGING, NEXT_PUBLIC_APP_URL: "https://tickettock.app" },
    ]) {
      applySettings(settings)
      const runtimeProblems =
        load("environment").getStagingConfigurationProblems()
      let buildProblems = []

      try {
        load("nextConfig")
      } catch (error) {
        buildProblems = error.message
          .split("\n")
          .filter(line => line.startsWith("- "))
          .map(line => line.slice(2))
      }

      assert.deepEqual(buildProblems, runtimeProblems)
    }
  })
})

describe("Stripe key guard and labels", () => {
  test("a live key is refused on staging", () => {
    applySettings(GOOD_STAGING)
    const environment = load("environment")
    assert.throws(() => environment.assertStripeKeyAllowed("sk_live_dummy"), /Refusing/)
    assert.doesNotThrow(() => environment.assertStripeKeyAllowed("sk_test_dummy"))
  })

  test("a live key is untouched on live", () => {
    applySettings(LIVE_LIKE)
    assert.doesNotThrow(() => load("environment").assertStripeKeyAllowed("sk_live_dummy"))
  })

  test("[STAGING] label only on staging", () => {
    applySettings(LIVE_LIKE)
    assert.equal(load("environment").withStagingLabel("Hello"), "Hello")
    applySettings(GOOD_STAGING)
    assert.equal(load("environment").withStagingLabel("Hello"), "[STAGING] Hello")
  })
})

describe("email allowlist", () => {
  test("live sends to anyone", () => {
    applySettings(LIVE_LIKE)
    assert.ok(load("environment").isEmailDeliveryAllowed("customer@example.com"))
  })

  test("staging with no allowlist sends nothing", () => {
    applySettings(GOOD_STAGING)
    assert.ok(!load("environment").isEmailDeliveryAllowed("me@tickettock.app"))
  })

  test("exact addresses and @domains match, case-insensitively", () => {
    applySettings({
      ...GOOD_STAGING,
      STAGING_EMAIL_ALLOWLIST: "Me@TicketTock.app, @qa.example.com",
    })
    const environment = load("environment")
    assert.ok(environment.isEmailDeliveryAllowed("me@tickettock.app"))
    assert.ok(environment.isEmailDeliveryAllowed("tester@QA.example.com"))
    assert.ok(!environment.isEmailDeliveryAllowed("dan@tickettock.app"))
    assert.ok(!environment.isEmailDeliveryAllowed("x@evilqa.example.com"))
    assert.ok(!environment.isEmailDeliveryAllowed("customer@example.com"))
  })

  test("logs show masked addresses", () => {
    applySettings(LIVE_LIKE)
    assert.equal(load("environment").maskEmailAddress("dan@tickettock.app"), "da***@tickettock.app")
  })
})

describe("support notification recipients", () => {
  test("live default is unchanged (Dan and Chad)", () => {
    applySettings(LIVE_LIKE)
    assert.deepEqual(
      load("supportEmailRecipients").getSupportEmailRecipients().map(r => r.email),
      ["dan@tickettock.app", "chad@tickettock.app"],
    )
  })

  test("staging default is nobody, even with an allowlist", () => {
    applySettings({ ...GOOD_STAGING, STAGING_EMAIL_ALLOWLIST: "@tickettock.app" })
    assert.deepEqual(load("supportEmailRecipients").getSupportEmailRecipients(), [])
  })

  test("configured list accepts named and plain entries and skips invalid ones", () => {
    applySettings({
      ...LIVE_LIKE,
      SUPPORT_NOTIFICATION_EMAILS: "Ops Team <ops@example.com>, help@example.com, not-an-email",
    })
    assert.deepEqual(load("supportEmailRecipients").getSupportEmailRecipients(), [
      { name: "Ops Team", email: "ops@example.com" },
      { name: "help", email: "help@example.com" },
    ])
  })

  test("staging only keeps configured recipients on the allowlist", () => {
    applySettings({
      ...GOOD_STAGING,
      SUPPORT_NOTIFICATION_EMAILS: "me@example.com, dan@tickettock.app",
      STAGING_EMAIL_ALLOWLIST: "me@example.com",
    })
    assert.deepEqual(
      load("supportEmailRecipients").getSupportEmailRecipients().map(r => r.email),
      ["me@example.com"],
    )
  })
})

describe("background job guard", () => {
  const runGuard = () =>
    load("backgroundJobGuard").refuseUnsafeBackgroundJob("test-job")

  test("live: jobs run and the database is not touched", async () => {
    applySettings(LIVE_LIKE)
    assert.equal(await runGuard(), null)
    assert.equal(database.calls, 0)
  })

  test("staging + live Stripe key: refused before touching the database", async () => {
    applySettings({ ...GOOD_STAGING, STRIPE_SECRET_KEY: "sk_live_dummy" })
    assert.equal((await runGuard()).status, 503)
    assert.equal(database.calls, 0)
  })

  test("staging + missing Stripe key: refused", async () => {
    const settings = { ...GOOD_STAGING }
    delete settings.STRIPE_SECRET_KEY
    applySettings(settings)
    assert.equal((await runGuard()).status, 503)
    assert.equal(database.calls, 0)
  })

  test("staging + live database name: refused before connecting", async () => {
    applySettings({ ...GOOD_STAGING, MONGODB_DB_NAME: "tickettock" })
    assert.equal((await runGuard()).status, 503)
    assert.equal(database.calls, 0)
  })

  test("staging + no marker in the database: refused", async () => {
    applySettings(GOOD_STAGING)
    assert.equal((await runGuard()).status, 503)
    assert.equal(database.calls, 1)
  })

  test("staging + marker with the wrong environment: refused", async () => {
    applySettings(GOOD_STAGING)
    database.marker = { _id: "environment", environment: "production" }
    assert.equal((await runGuard()).status, 503)
  })

  test("staging + database error: refused", async () => {
    applySettings(GOOD_STAGING)
    database.fail = true
    assert.equal((await runGuard()).status, 503)
  })

  test("staging + marker present: allowed, then cached", async () => {
    applySettings(GOOD_STAGING)
    database.marker = { _id: "environment", environment: "staging" }
    const guard = load("backgroundJobGuard")
    assert.equal(await guard.refuseUnsafeBackgroundJob("first"), null)
    assert.equal(await guard.refuseUnsafeBackgroundJob("second"), null)
    assert.equal(database.calls, 1)
  })
})
