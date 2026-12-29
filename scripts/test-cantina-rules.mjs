// scripts/test-cantina-rules.mjs
//
// Tests for the California Cantina pilot rules:
// - when ticket sales close (lib/events/salesWindow.ts, item 2)
// - what buyers see about tickets left (lib/events/ticketsRemaining.ts, item 5)
// - door control: guest list, offline scans, counts (lib/checkin/doorRules.ts, item 8)
// Run: npm run test:cantina-rules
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

const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "cantina-rules-"))
after(() => fs.rmSync(outputDir, { recursive: true, force: true }))

function load(relativePath) {
  const { outputText } = ts.transpileModule(
    fs.readFileSync(path.join(projectRoot, relativePath), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  )
  const compiled = path.join(outputDir, path.basename(relativePath).replace(/\.ts$/, ".js"))
  fs.writeFileSync(compiled, outputText)
  return require(compiled)
}

const {
  eventSalesCloseAt,
  areEventSalesOpen,
  clampPriceDropEndToEventStart,
  salesStillOpenFilter,
} = load("lib/events/salesWindow.ts")

const {
  publicAvailability,
  resolveTicketsRemainingDisplay,
  DEFAULT_LOW_THRESHOLD,
} = load("lib/events/ticketsRemaining.ts")

const at = (time) => new Date(`2026-12-05T${time}:00Z`)

describe("ticket sales window (item 2)", () => {
  const event = {
    startsAt: at("21:00"),
    endsAt: at("23:30"),
    salesEndAt: at("23:30"),
  }

  test("sales stay open after the start until the sales end", () => {
    assert.equal(areEventSalesOpen(event, at("22:00")), true)
    assert.equal(areEventSalesOpen(event, at("23:30")), false)
  })

  test("an event without a sales end closes at the start, as before", () => {
    const old = { startsAt: at("21:00"), endsAt: at("23:30") }
    assert.equal(eventSalesCloseAt(old).getTime(), at("21:00").getTime())
    assert.equal(areEventSalesOpen(old, at("21:00")), false)
  })

  test("price drops end by the event start", () => {
    assert.equal(
      clampPriceDropEndToEventStart({
        dropStartAt: at("10:00"),
        dropEndAt: at("23:30"),
        eventStartsAt: at("21:00"),
      }).getTime(),
      at("21:00").getTime(),
    )
  })

  test("a drop schedule that already ends before the start is unchanged", () => {
    assert.equal(
      clampPriceDropEndToEventStart({
        dropStartAt: at("10:00"),
        dropEndAt: at("20:00"),
        eventStartsAt: at("21:00"),
      }).getTime(),
      at("20:00").getTime(),
    )
  })

  test("a missing event start never breaks the drop schedule", () => {
    assert.equal(
      clampPriceDropEndToEventStart({
        dropStartAt: at("10:00"),
        dropEndAt: at("23:30"),
        eventStartsAt: undefined,
      }).getTime(),
      at("23:30").getTime(),
    )
  })

  test("listing filter matches upcoming events or open sales", () => {
    const filter = salesStillOpenFilter(at("22:00"))
    assert.deepEqual(filter.$or[0], { startsAt: { $gt: at("22:00") } })
    assert.deepEqual(filter.$or[1], { salesEndAt: { $gt: at("22:00") } })
  })
})

describe("tickets remaining (item 5)", () => {
  test("events saved before the setting keep showing counts", () => {
    assert.equal(resolveTicketsRemainingDisplay({}), "shown")
    assert.deepEqual(
      publicAvailability({ event: {}, availableQuantity: 37, maximumPurchase: 8 }),
      { availableQuantity: 37, remainingQuantity: 37, fewLeft: false },
    )
  })

  test("hidden: the real count never leaves the server", () => {
    const result = publicAvailability({
      event: { ticketsRemainingDisplay: "hidden" },
      availableQuantity: 37,
      maximumPurchase: 8,
    })
    assert.deepEqual(result, { availableQuantity: 8, remainingQuantity: null, fewLeft: false })
  })

  test("hidden: sold out still shows as zero", () => {
    const result = publicAvailability({
      event: { ticketsRemainingDisplay: "hidden" },
      availableQuantity: 0,
      maximumPurchase: 8,
    })
    assert.equal(result.availableQuantity, 0)
  })

  test("only when low: 'few left' at or under the threshold, never the number", () => {
    const event = { ticketsRemainingDisplay: "low", ticketsRemainingLowThreshold: 5 }
    assert.equal(publicAvailability({ event, availableQuantity: 6, maximumPurchase: 8 }).fewLeft, false)
    const low = publicAvailability({ event, availableQuantity: 5, maximumPurchase: 8 })
    assert.equal(low.fewLeft, true)
    assert.equal(low.remainingQuantity, null)
  })

  test("only when low uses the default threshold when none is set", () => {
    const event = { ticketsRemainingDisplay: "low" }
    assert.equal(
      publicAvailability({ event, availableQuantity: DEFAULT_LOW_THRESHOLD, maximumPurchase: 8 }).fewLeft,
      true,
    )
  })
})

const {
  ROLE_PRESETS,
  TEAM_PERMISSIONS,
  can,
  normalizePermissions,
  ownerAccess,
} = load("lib/team/permissions.ts")

describe("team permissions (item 6)", () => {
  const member = (permissions) => ({
    isOwner: false,
    isAdmin: false,
    permissions,
  })

  test("the owner can do everything", () => {
    const owner = ownerAccess("owner-id")
    for (const permission of TEAM_PERMISSIONS) {
      assert.equal(can(owner, permission), true)
    }
  })

  test("marketing creates and edits, but can't publish, set prices or see money", () => {
    const marketing = member(ROLE_PRESETS.marketing)
    assert.equal(can(marketing, "events.create"), true)
    assert.equal(can(marketing, "events.edit"), true)
    assert.equal(can(marketing, "sales.view"), true)
    assert.equal(can(marketing, "events.publish"), false)
    assert.equal(can(marketing, "prices.edit"), false)
    assert.equal(can(marketing, "revenue.view"), false)
    assert.equal(can(marketing, "team.manage"), false)
  })

  test("door staff can only scan", () => {
    const door = member(ROLE_PRESETS.door)
    assert.deepEqual(
      TEAM_PERMISSIONS.filter((permission) => can(door, permission)),
      ["checkin.scan"],
    )
  })

  test("read-only sees sales and money, changes nothing", () => {
    const readonly = member(ROLE_PRESETS.readonly)
    assert.equal(can(readonly, "sales.view"), true)
    assert.equal(can(readonly, "revenue.view"), true)
    for (const permission of ["events.create", "events.edit", "events.publish", "prices.edit", "refunds.manage", "checkin.scan", "team.manage"]) {
      assert.equal(can(readonly, permission), false, permission)
    }
  })

  test("unknown permission strings are dropped", () => {
    assert.deepEqual(
      normalizePermissions(["payouts.manage", "checkin.scan", "checkin.scan", 7]),
      ["checkin.scan"],
    )
  })

  test("no role includes payouts or bank details", () => {
    for (const permissions of Object.values(ROLE_PRESETS)) {
      assert.equal(permissions.some((permission) => /payout|bank/.test(permission)), false)
    }
  })
})

const {
  checkInWindowError,
  doorDisplayName,
  doorCounts,
  normalizeSyncItems,
  normalizeSearch,
  shortTicketCode,
  csvField,
  MAX_SYNC_ITEMS,
} = load("lib/checkin/doorRules.ts")

describe("door control (item 8)", () => {
  const event = {
    startsAt: at("21:00"),
    endsAt: at("23:30"),
    doorsOpenAt: at("20:00"),
  }
  const hash = "a".repeat(64)

  test("scanning opens 12h before doors and closes 24h after the end", () => {
    assert.equal(checkInWindowError(event, at("07:59")), "check_in_not_open")
    assert.equal(checkInWindowError(event, at("08:00")), null)
    assert.equal(checkInWindowError(event, at("22:00")), null)
    assert.equal(
      checkInWindowError(event, new Date("2026-12-06T23:31:00Z")),
      "check_in_closed",
    )
  })

  test("door staff see first name and last initial; full name with customer access", () => {
    assert.equal(doorDisplayName("  juan  carlos pérez ", false), "juan P.")
    assert.equal(doorDisplayName("Juan Carlos Pérez", true), "Juan Carlos Pérez")
    assert.equal(doorDisplayName("Cher", false), "Cher")
    assert.equal(doorDisplayName("", false), null)
    assert.equal(doorDisplayName(null, true), null)
  })

  test("counts: listed tickets are sold but not in; refunded ones don't count", () => {
    assert.deepEqual(
      doorCounts(["active", "used", "used", "listed_for_resale", "refunded"]),
      { sold: 4, checkedIn: 2, toCome: 2 },
    )
  })

  test("sync batch: one per ticket, earliest scan wins, bad items rejected", () => {
    const now = at("23:00")
    const { items, rejected } = normalizeSyncItems(
      [
        { tokenHash: hash.toUpperCase(), scannedAt: at("22:10").toISOString() },
        { tokenHash: hash, scannedAt: at("21:50").toISOString() },
        { publicId: "TT-abc123", scannedAt: "not a date" },
        { tokenHash: "nope" },
        { publicId: "<script>" },
      ],
      now,
    )

    assert.equal(rejected, 2)
    assert.equal(items.length, 2)
    const scan = items.find((item) => item.key === `h:${hash}`)
    assert.equal(scan.scannedAt.getTime(), at("21:50").getTime())
    const tap = items.find((item) => item.key === "p:TT-abc123")
    assert.equal(tap.scannedAt.getTime(), now.getTime())
  })

  test("sync batch: future or very old scan times count as now", () => {
    const now = at("23:00")
    const { items } = normalizeSyncItems(
      [
        { tokenHash: hash, scannedAt: at("23:30").toISOString() },
        { publicId: "TT-old0001", scannedAt: "2026-12-01T10:00:00Z" },
      ],
      now,
    )
    for (const item of items) {
      assert.equal(item.scannedAt.getTime(), now.getTime())
    }
  })

  test("sync batch: at most MAX_SYNC_ITEMS are read", () => {
    const many = Array.from({ length: MAX_SYNC_ITEMS + 3 }, (_, index) => ({
      publicId: `TT-${String(index).padStart(6, "0")}`,
    }))
    const { items, rejected } = normalizeSyncItems(many, at("23:00"))
    assert.equal(items.length, MAX_SYNC_ITEMS)
    assert.equal(rejected, 3)
  })

  test("search ignores accents and case; short code is the last 6 characters", () => {
    assert.equal(normalizeSearch("  JOSÉ Muñoz "), "jose munoz")
    assert.equal(shortTicketCode("tt_9f2k-x7q1ab"), "X7Q1AB")
  })

  test("CSV fields are quoted and never run as formulas", () => {
    assert.equal(csvField('Ana "La Jefa"'), '"Ana ""La Jefa"""')
    assert.equal(csvField("=HYPERLINK(1)"), `"'=HYPERLINK(1)"`)
    assert.equal(csvField(null), '""')
    assert.equal(csvField(42), '"42"')
  })
})

const { safeCallbackUrl } = load("lib/auth/safeCallbackUrl.ts")

describe("back to checkout after sign-in", () => {
  test("a path on this site is kept, query and anchor included", () => {
    assert.equal(
      safeCallbackUrl("/events/fiesta?tier=abc&qty=2#tickets"),
      "/events/fiesta?tier=abc&qty=2#tickets",
    )
  })

  test("other sites and tricks fall back to the dashboard", () => {
    for (const value of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "/ok\nLocation: x",
      ["/events/a"],
      undefined,
    ]) {
      assert.equal(safeCallbackUrl(value), "/dashboard")
    }
  })
})
