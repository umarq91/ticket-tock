// scripts/test-other-app-protections.mjs
//
// Tickets from other apps on TockTrade: when they stop selling (QR tickets
// at the start, transfers 1 hour before), the start-time cross-check that
// flags listings for Admin, and the "Wrong date or event" problem report.
// Run: npm run test:other-app-protections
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

const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "other-app-protections-"))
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
  isOtherAppOnSaleWindow,
  otherAppOnSaleFilter,
  otherAppSalesEndAt,
  resumedTransferDeadlineAt,
  transferDeadlineAt,
} = load("lib/commerce/otherAppCutoffs.ts")
const { checkEventDate, sameEventName, samePlace } = load("lib/commerce/eventDateMatch.ts")
const { canOpenClaim } = load("lib/commerce/externalClaimWindows.ts")

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const start = new Date("2026-12-20T00:00:00Z") // Sat 20 Dec, 18:00 in Mexico City

describe("selling cut-offs", () => {
  test("QR tickets sell right up to the start", () => {
    assert.equal(otherAppSalesEndAt("bearer_qr", start).getTime(), start.getTime())
    assert.equal(isOtherAppOnSaleWindow("bearer_qr", start, new Date(start.getTime() - MINUTE)), true)
    assert.equal(isOtherAppOnSaleWindow("bearer_qr", start, start), false)
  })

  test("transfers stop 1 hour before the start", () => {
    assert.equal(otherAppSalesEndAt("platform_transfer", start).getTime(), start.getTime() - HOUR)
    assert.equal(
      isOtherAppOnSaleWindow("platform_transfer", start, new Date(start.getTime() - HOUR - MINUTE)),
      true,
    )
    assert.equal(
      isOtherAppOnSaleWindow("platform_transfer", start, new Date(start.getTime() - 59 * MINUTE)),
      false,
    )
  })

  test("the feed filter uses each method's own cut-off", () => {
    const now = new Date("2026-12-19T12:00:00Z")
    const filter = otherAppOnSaleFilter(now)
    const byMethod = Object.fromEntries(
      filter.$or.map((part) => [part.deliveryMethod, part["event.startsAt"].$gt.getTime()]),
    )
    assert.deepEqual(byMethod, {
      bearer_qr: now.getTime(),
      platform_transfer: now.getTime() + HOUR,
    })
  })

  test("transfer deadline: 24 hours after paying, at most 30 minutes before the start", () => {
    const early = new Date(start.getTime() - 5 * DAY)
    assert.equal(transferDeadlineAt(early, start).getTime(), early.getTime() + DAY)

    // Bought just before the 1-hour cut-off: still 30 minutes to send it.
    const late = new Date(start.getTime() - HOUR - MINUTE)
    assert.equal(transferDeadlineAt(late, start).getTime(), start.getTime() - 30 * MINUTE)
  })
})

describe("date cross-check", () => {
  const event = {
    name: "Lollapalooza Mexico 2027",
    venueName: "Parque Cerrillos",
    city: "Mexico City",
    startsAt: start,
  }
  const tickettock = (startsAt, extra = {}) => ({
    source: "tickettock_event",
    name: "Lollapalooza Mexico",
    venueName: "Parque Cerrillos",
    city: "Mexico City",
    startsAt,
    ...extra,
  })
  const listing = (startsAt, extra = {}) => ({
    source: "tocktrade_listings",
    name: "lollapalooza mexico 2027",
    venueName: "Parque Cerrillos",
    city: "Mexico City",
    startsAt,
    ...extra,
  })

  test("names and places match loosely", () => {
    assert.equal(sameEventName("Lollapalooza Mexico 2027", "Lollapalooza Mexico"), true)
    assert.equal(sameEventName("Bad Bunny en Mexico City", "Bad Bunny: Most Wanted Tour"), true)
    assert.equal(sameEventName("Coldplay", "Metallica"), false)
    assert.equal(samePlace({ venueName: "Estadio Nacional", city: "Mexico City" }, { venueName: "Estádio Nacional", city: "Coyoacán" }), true)
    assert.equal(samePlace({ venueName: "Movistar Arena", city: "Mexico City" }, { venueName: "Estadio Sausalito", city: "Guadalajara" }), false)
  })

  test("no known event: nothing to compare", () => {
    assert.equal(checkEventDate(event, []).status, "no_reference")
    assert.equal(
      checkEventDate(event, [tickettock(start, { name: "Metallica", venueName: "Estadio Nacional" })]).status,
      "no_reference",
    )
  })

  test("within 1 hour of a Ticket-Tock event: matched", () => {
    const result = checkEventDate(event, [tickettock(new Date(start.getTime() + 45 * MINUTE))])
    assert.equal(result.status, "matched")
    assert.equal(result.referenceSource, "tickettock_event")
  })

  test("an earlier date than the real event: flagged, with the real time", () => {
    const real = new Date(start.getTime() + 14 * DAY)
    const result = checkEventDate(event, [tickettock(real)])
    assert.equal(result.status, "flagged")
    assert.equal(result.referenceStartsAt.getTime(), real.getTime())
  })

  test("a Ticket-Tock event wins over other listings", () => {
    const real = new Date(start.getTime() + 2 * DAY)
    const result = checkEventDate(event, [listing(start), tickettock(real)])
    assert.equal(result.status, "flagged")
    assert.equal(result.referenceSource, "tickettock_event")
  })

  test("other listings: matched if any agrees, flagged if all differ", () => {
    assert.equal(checkEventDate(event, [listing(new Date(start.getTime() + DAY)), listing(start)]).status, "matched")
    const result = checkEventDate(event, [listing(new Date(start.getTime() + 3 * HOUR))])
    assert.equal(result.status, "flagged")
    assert.equal(result.referenceSource, "tocktrade_listings")
  })

  test("a multi-day Ticket-Tock event matches any day inside it", () => {
    const festival = tickettock(new Date(start.getTime() - DAY), { endsAt: new Date(start.getTime() + DAY) })
    assert.equal(checkEventDate(event, [festival]).status, "matched")
  })
})

describe("problem reports", () => {
  const order = (status, extra = {}) => ({
    status,
    claim: null,
    deliveryMethod: "bearer_qr",
    eventStartsAt: start,
    ...extra,
  })
  const before = new Date(start.getTime() - DAY)
  const afterWindow = new Date(start.getTime() + 3 * DAY)

  test("wrong date or event: any time until the seller is paid", () => {
    for (const status of ["awaiting_transfer", "transfer_sent", "delivered", "payout_due"]) {
      assert.equal(canOpenClaim(order(status), "wrong_event", before), true, status)
      assert.equal(canOpenClaim(order(status), "wrong_event", afterWindow), true, status)
    }
    for (const status of ["paid_out", "refunded", "claim_open", "pending_payment", "expired"]) {
      assert.equal(canOpenClaim(order(status), "wrong_event", before), false, status)
    }
  })

  test("only one report per order", () => {
    assert.equal(canOpenClaim(order("delivered", { claim: { state: "resolved_seller" } }), "wrong_event", before), false)
  })

  test("door problems keep their window", () => {
    assert.equal(canOpenClaim(order("delivered"), "turned_away", before), false)
    assert.equal(canOpenClaim(order("delivered"), "turned_away", new Date(start.getTime() + HOUR)), true)
    assert.equal(canOpenClaim(order("delivered"), "turned_away", afterWindow), false)
    assert.equal(canOpenClaim(order("payout_due"), "turned_away", new Date(start.getTime() + HOUR)), false)
  })
})

// --- Refund fix: buyer confirmation before payout (all countries) ---------
//
// The database conditions in lib/commerce/externalOrderRules.ts are checked
// here against sample orders with a small evaluator for the operators they
// use. Races are replayed as "both sides read the same order, then each
// applies its conditional update in turn": the second must find the order
// changed and do nothing. (No database here: MongoDB itself guarantees that
// one conditional update on one order happens all at once.)

const rules = load("lib/commerce/externalOrderRules.ts")
const windows = load("lib/commerce/externalClaimWindows.ts")

function valueAt(doc, path) {
  return path.split(".").reduce((value, key) => (value == null ? undefined : value[key]), doc)
}

function same(a, b) {
  if (a instanceof Date || b instanceof Date) return a != null && b != null && +a === +b
  return a === b
}

function matchValue(value, condition) {
  if (condition === null) return value === null || value === undefined
  if (condition instanceof Date || typeof condition !== "object") return same(value ?? null, condition)
  for (const [operator, argument] of Object.entries(condition)) {
    switch (operator) {
      case "$eq":
        if (!matchValue(value, argument)) return false
        break
      case "$ne":
        if (matchValue(value, argument)) return false
        break
      case "$in":
        if (!argument.some((entry) => matchValue(value, entry))) return false
        break
      case "$nin":
        if (argument.some((entry) => matchValue(value, entry))) return false
        break
      case "$lt":
        if (!(value != null && +value < +argument)) return false
        break
      case "$lte":
        if (!(value != null && +value <= +argument)) return false
        break
      case "$gt":
        if (!(value != null && +value > +argument)) return false
        break
      default:
        throw new Error(`Operator not handled by the test: ${operator}`)
    }
  }
  return true
}

function matches(doc, filter) {
  return Object.entries(filter).every(([key, condition]) => {
    if (key === "$or") return condition.some((part) => matches(doc, part))
    if (key === "$and") return condition.every((part) => matches(doc, part))
    return matchValue(valueAt(doc, key), condition)
  })
}

// One conditional update: the changed order, or null if it didn't match.
function update(doc, filter, set) {
  if (!matches(doc, filter)) return null
  const next = structuredClone(doc)
  for (const [path, value] of Object.entries(set)) {
    const keys = path.split(".")
    let target = next
    for (const key of keys.slice(0, -1)) target = target[key]
    target[keys.at(-1)] = value
  }
  return next
}

const ID = "order1"
const BUYER = "buyer1"
const SELLER = "seller1"
const paidAt = new Date(start.getTime() - 12 * HOUR)

// A paid transfer sale waiting for the seller.
function transferOrder(extra = {}) {
  return {
    _id: ID,
    buyerId: BUYER,
    sellerId: SELLER,
    listingId: "listing1",
    deliveryMethod: "platform_transfer",
    currency: "MXN",
    status: "awaiting_transfer",
    eventStartsAt: start,
    paidAt,
    transferDeadlineAt: transferDeadlineAt(paidAt, start),
    transferSentAt: null,
    // Stripe payouts always need the seller's proof.
    sellerEvidenceAt: paidAt,
    buyerConfirmedAt: null,
    confirmationRequiredAt: null,
    sentReminderAt: null,
    eventReminderAt: null,
    claim: null,
    payoutEligibleAt: new Date(start.getTime() + 5 * DAY),
    paidOutAt: null,
    refundedAt: null,
    refundStartedAt: null,
    ...extra,
  }
}

// What the seller's "I've sent the transfer" writes.
function markSent(order, now) {
  return update(order, rules.markSentFilter(ID, SELLER, now), {
    status: "transfer_sent",
    transferSentAt: now,
    confirmationRequiredAt: now,
  })
}

function openReview(order, now) {
  return update(order, rules.confirmationReviewFilter(now), {
    status: "claim_open",
    claim: rules.confirmationReviewClaim(now),
  })
}

function makeDue(order, now) {
  return update(order, rules.payoutDueFilter(now, []), { status: "payout_due" })
}

function markPaid(order, now) {
  return update(order, rules.payoutStartFilter(now), { status: "paid_out", paidOutAt: now })
}

function lockRefund(order, now, expect = {}) {
  return update(order, rules.refundLockFilter(ID, expect), { refundStartedAt: now })
}

const sentAt = new Date(start.getTime() - 6 * HOUR)
const afterPayoutDate = new Date(start.getTime() + 6 * DAY)

describe("refund fix: seller taps sent, buyer never answers", () => {
  const sent = markSent(transferOrder(), sentAt)

  test("tapping sent requires the buyer's confirmation from then on", () => {
    assert.ok(sent)
    assert.equal(sent.status, "transfer_sent")
    assert.equal(+sent.confirmationRequiredAt, +sentAt)
  })

  test("it never becomes payout due on its own, even long after the payout date", () => {
    assert.equal(makeDue(sent, afterPayoutDate), null)
    assert.equal(makeDue(sent, new Date(start.getTime() + 60 * DAY)), null)
  })

  test("The payout refuses it", () => {
    assert.equal(markPaid({ ...sent, status: "payout_due" }, afterPayoutDate), null)
  })

  test("24 hours after the start it goes to admin review, money held", () => {
    const reviewed = openReview(sent, new Date(start.getTime() + DAY))
    assert.ok(reviewed)
    assert.equal(reviewed.status, "claim_open")
    assert.equal(reviewed.claim.state, "needs_review")
    assert.equal(reviewed.claim.openedBy, "rules")
    assert.equal(reviewed.refundStartedAt, null)
    assert.equal(reviewed.refundedAt, null)
    assert.equal(makeDue(reviewed, afterPayoutDate), null)
    assert.equal(markPaid({ ...reviewed, status: "payout_due" }, afterPayoutDate), null)
  })

  test("an admin deciding for the seller releases it on the usual date", () => {
    const reviewed = openReview(sent, new Date(start.getTime() + DAY))
    const decided = update(reviewed, rules.openClaimDecisionFilter(ID), {
      "claim.state": "resolved_seller",
      status: "delivered",
    })
    assert.ok(decided)
    assert.equal(makeDue(decided, new Date(start.getTime() + 4 * DAY)), null)
    const due = makeDue(decided, afterPayoutDate)
    assert.ok(due)
    assert.ok(markPaid(due, afterPayoutDate))
  })
})

describe("refund fix: the 24-hour boundary", () => {
  const sent = markSent(transferOrder(), sentAt)
  const justBefore = new Date(start.getTime() + DAY - 1)
  const exactly = new Date(start.getTime() + DAY)

  test("review opens at exactly 24 hours after the start, not a moment before", () => {
    assert.equal(openReview(sent, justBefore), null)
    assert.ok(openReview(sent, exactly))
  })

  test("the buyer can report non-receipt after the start until review opens", () => {
    for (const when of [new Date(start.getTime() + HOUR), justBefore, exactly, new Date(start.getTime() + DAY + 9 * MINUTE)]) {
      assert.equal(canOpenClaim(sent, "transfer_not_received", when), true, when.toISOString())
    }
  })

  test("older sales (sent before the rule) keep a 24-hour window after the start", () => {
    const legacy = { ...sent, confirmationRequiredAt: null }
    assert.equal(canOpenClaim(legacy, "transfer_not_received", justBefore), true)
    assert.equal(canOpenClaim(legacy, "transfer_not_received", exactly), false)
  })

  test("once confirmed, non-receipt can only be reported before the start (as before)", () => {
    const confirmed = { ...sent, status: "delivered", buyerConfirmedAt: sentAt }
    assert.equal(canOpenClaim(confirmed, "transfer_not_received", new Date(start.getTime() - HOUR)), true)
    assert.equal(canOpenClaim(confirmed, "transfer_not_received", new Date(start.getTime() + HOUR)), false)
  })
})

describe("refund fix: late confirmation or report", () => {
  const sent = markSent(transferOrder(), sentAt)
  const late = new Date(start.getTime() + 20 * HOUR)
  const reviewed = openReview(sent, new Date(start.getTime() + DAY))

  test("confirming after the event, before review, pays the seller on the usual date", () => {
    const confirmed = update(sent, rules.confirmReceivedFilter(ID, BUYER), {
      status: "delivered",
      buyerConfirmedAt: late,
    })
    assert.ok(confirmed)
    assert.equal(openReview(confirmed, new Date(start.getTime() + 2 * DAY)), null)
    const due = makeDue(confirmed, afterPayoutDate)
    assert.ok(due)
    assert.ok(markPaid(due, afterPayoutDate))
  })

  test("confirming during the review closes it for the seller", () => {
    assert.equal(windows.canConfirmReceived(reviewed), true)
    assert.equal(update(reviewed, rules.confirmReceivedFilter(ID, BUYER), { status: "delivered" }), null)
    const confirmed = update(reviewed, rules.confirmDuringReviewFilter(ID, BUYER), {
      status: "delivered",
      buyerConfirmedAt: late,
      "claim.state": "resolved_seller",
    })
    assert.ok(confirmed)
    assert.ok(makeDue(confirmed, afterPayoutDate))
  })

  test("reporting during the review keeps it with the admin", () => {
    assert.deepEqual(
      windows.buyerClaimReasons(reviewed, ["transfer_not_received", "turned_away", "ticket_invalid", "wrong_event", "other"], late),
      ["transfer_not_received", "wrong_event", "other"],
    )
    const reported = update(reviewed, rules.reportDuringReviewFilter(ID, BUYER), {
      "claim.description": "Never arrived in the app.",
      "claim.openedBy": "buyer",
    })
    assert.ok(reported)
    assert.equal(reported.claim.state, "needs_review")
    assert.equal(windows.canReportDuringReview(reported, "transfer_not_received"), false)
  })

  test("someone else can't confirm or report", () => {
    assert.equal(update(sent, rules.confirmReceivedFilter(ID, SELLER), {}), null)
    assert.equal(update(reviewed, rules.reportDuringReviewFilter(ID, SELLER), {}), null)
  })
})

describe("refund fix: repeated job runs", () => {
  const sent = markSent(transferOrder(), sentAt)

  test("review opens once", () => {
    const reviewed = openReview(sent, new Date(start.getTime() + DAY))
    assert.equal(openReview(reviewed, new Date(start.getTime() + DAY + 10 * MINUTE)), null)
  })

  test("the 'sent' reminder is sent once", () => {
    const claimed = update(sent, rules.buyerReminderFilter("sent", sentAt, ID), { sentReminderAt: sentAt })
    assert.ok(claimed)
    assert.equal(update(claimed, rules.buyerReminderFilter("sent", sentAt, ID), { sentReminderAt: sentAt }), null)
    assert.equal(update(claimed, rules.buyerReminderFilter("sent", new Date(sentAt.getTime() + HOUR)), { sentReminderAt: sentAt }), null)
  })

  test("the before-event reminder comes within 3 hours of the start, 30 minutes after the first, once", () => {
    const reminded = { ...sent, sentReminderAt: sentAt }
    const event = (now) => update(reminded, rules.buyerReminderFilter("event", now, ID), { eventReminderAt: now })
    assert.equal(event(new Date(start.getTime() - 4 * HOUR)), null, "too early")
    const due = event(new Date(start.getTime() - 2 * HOUR))
    assert.ok(due)
    assert.equal(update(due, rules.buyerReminderFilter("event", new Date(start.getTime() - HOUR), ID), {}), null, "only once")
    assert.equal(event(new Date(start.getTime() + MINUTE)), null, "not after the start")
    const justSent = { ...sent, sentReminderAt: new Date(start.getTime() - 2 * HOUR) }
    assert.equal(update(justSent, rules.buyerReminderFilter("event", new Date(start.getTime() - 110 * MINUTE), ID), {}), null, "not right after the first")
  })

  test("no reminders once the buyer confirmed or reported", () => {
    const confirmed = { ...sent, status: "delivered", buyerConfirmedAt: sentAt }
    assert.equal(update(confirmed, rules.buyerReminderFilter("sent", sentAt, ID), {}), null)
    const reported = { ...sent, status: "claim_open", claim: { state: "awaiting_seller" } }
    assert.equal(update(reported, rules.buyerReminderFilter("sent", sentAt, ID), {}), null)
  })

  test("a due payout isn't moved twice", () => {
    const confirmed = { ...sent, status: "delivered", buyerConfirmedAt: sentAt }
    const due = makeDue(confirmed, afterPayoutDate)
    assert.equal(makeDue(due, afterPayoutDate), null)
  })
})

describe("refund fix: races with Mark as paid", () => {
  const due = { ...markSent(transferOrder(), sentAt), status: "payout_due", buyerConfirmedAt: sentAt }
  const now = afterPayoutDate

  test("report first, then Mark as paid: not paid", () => {
    const reported = update(due, rules.openClaimFilter(ID, BUYER, "payout_due"), {
      status: "claim_open",
      claim: { state: "awaiting_seller", reason: "wrong_event" },
    })
    assert.ok(reported)
    assert.equal(markPaid(reported, now), null)
  })

  test("Mark as paid first, then report: the report is refused", () => {
    const paid = markPaid(due, now)
    assert.ok(paid)
    assert.equal(canOpenClaim(paid, "wrong_event", now), false)
    assert.equal(update(paid, rules.openClaimFilter(ID, BUYER, "payout_due"), {}), null)
  })

  test("refund first, then Mark as paid: not paid", () => {
    const locked = lockRefund({ ...due, status: "claim_open" }, now)
    assert.ok(locked)
    assert.equal(markPaid({ ...locked, status: "payout_due" }, now), null)
    const refunded = { ...locked, status: "refunded", refundedAt: now }
    assert.equal(markPaid({ ...refunded, status: "payout_due" }, now), null)
  })

  test("Mark as paid first, then refund: never refunded automatically", () => {
    const paid = markPaid(due, now)
    assert.equal(lockRefund(paid, now), null)
    assert.equal(matches(paid, rules.refundResumeFilter(ID)), false)
  })

  test("a refund already started is finished, never paid", () => {
    const locked = lockRefund({ ...due, status: "claim_open" }, now)
    assert.equal(lockRefund(locked, now), null, "locked once")
    assert.equal(matches(locked, rules.refundResumeFilter(ID)), true, "next run finishes it")
  })

  test("Mark as paid only once", () => {
    const paid = markPaid(due, now)
    assert.equal(markPaid(paid, now), null)
  })

  test("admin decision and the rules at the same moment: only one wins", () => {
    const claim = { ...due, status: "claim_open", claim: { state: "awaiting_seller" } }
    const byAdmin = update(claim, rules.openClaimDecisionFilter(ID), { "claim.state": "resolved_seller", status: "delivered" })
    assert.ok(byAdmin)
    assert.equal(update(byAdmin, rules.openClaimDecisionFilter(ID, ["awaiting_seller"]), { "claim.state": "resolved_buyer" }), null)
  })
})

describe("refund fix: what stays the same", () => {
  test("seller never taps sent: refund only while still waiting", () => {
    const waiting = transferOrder()
    const late = new Date(waiting.transferDeadlineAt.getTime() + MINUTE)
    const expect = { status: "awaiting_transfer", transferDeadlineAt: { $lt: late } }
    const locked = lockRefund(waiting, late, expect)
    assert.ok(locked)
    assert.equal(markSent(locked, late), null, "too late to tap sent")
    // Tapped sent just in time: the missed-transfer refund doesn't apply.
    const sentInTime = markSent(waiting, new Date(waiting.transferDeadlineAt.getTime() - MINUTE))
    assert.equal(lockRefund(sentInTime, late, expect), null)
  })

  test("QR tickets: delivered at payment, paid on the usual date", () => {
    const qr = transferOrder({ deliveryMethod: "bearer_qr", status: "delivered", transferDeadlineAt: null })
    assert.equal(openReview(qr, afterPayoutDate), null)
    assert.equal(update(qr, rules.buyerReminderFilter("sent", sentAt, ID), {}), null)
    const due = makeDue(qr, afterPayoutDate)
    assert.ok(due)
    assert.ok(markPaid(due, afterPayoutDate))
  })

  test("older unconfirmed sales: no reminder, no review, no refund, due as before, but not payable", () => {
    const legacy = transferOrder({ status: "transfer_sent", transferSentAt: sentAt })
    assert.equal(rules.isLegacyUnconfirmedTransfer(legacy), true)
    assert.equal(update(legacy, rules.buyerReminderFilter("sent", sentAt, ID), {}), null)
    assert.equal(update(legacy, rules.buyerReminderFilter("event", new Date(start.getTime() - HOUR), ID), {}), null)
    assert.equal(openReview(legacy, afterPayoutDate), null)
    const due = makeDue(legacy, afterPayoutDate)
    assert.ok(due, "becomes payout due exactly as before")
    assert.equal(markPaid(due, afterPayoutDate), null, "The payout refuses it")
    assert.equal(due.refundStartedAt, null)
  })

  test("older sales the buyer did confirm are paid as before", () => {
    const legacy = transferOrder({ status: "delivered", transferSentAt: sentAt, buyerConfirmedAt: sentAt })
    assert.equal(rules.isLegacyUnconfirmedTransfer(legacy), false)
    const due = makeDue(legacy, afterPayoutDate)
    assert.ok(markPaid(due, afterPayoutDate))
  })

  test("flagged listings still wait for the date check", () => {
    const confirmed = { ...markSent(transferOrder(), sentAt), status: "delivered", buyerConfirmedAt: sentAt }
    assert.equal(update(confirmed, rules.payoutDueFilter(afterPayoutDate, ["listing1"]), { status: "payout_due" }), null)
  })
})

describe("Ticketmaster-only MVP protection", () => {
  const { externalPayoutEligibleAt } = load("lib/commerce/resalePayoutPolicy.ts")
  const end = new Date(start.getTime() + 4 * HOUR)
  const due = new Date(end.getTime() + 72 * HOUR)

  test("new payout delay is end + 72h; historical policy remains start + 5d", () => {
    assert.equal(+externalPayoutEligibleAt(start, end), +due)
    assert.equal(+externalPayoutEligibleAt(start), +start + 5 * DAY)
    assert.throws(() => externalPayoutEligibleAt(start, start))
  })
  test("seller evidence needed; confirmation cannot precede official transfer", () => {
    const created = transferOrder({ eventEndsAt: end, payoutEligibleAt: due })
    assert.equal(matches(created, rules.confirmReceivedFilter(ID, BUYER)), false)
    const sent = { ...created, status: "transfer_sent", sellerEvidenceAt: sentAt }
    assert.equal(matches(sent, rules.confirmReceivedFilter(ID, BUYER)), true)
    assert.equal(matches({ ...sent, sellerEvidenceAt: null }, rules.confirmReceivedFilter(ID, BUYER)), false)
  })
  test("new order cannot become payable early or during a chargeback", () => {
    const delivered = transferOrder({
      eventEndsAt: end, payoutEligibleAt: due, status: "delivered",
      sellerEvidenceAt: sentAt, buyerEvidenceAt: paidAt, buyerConfirmedAt: paidAt,
    })
    assert.equal(makeDue(delivered, new Date(+due - 1)), null)
    assert.equal(makeDue({ ...delivered, sellerEvidenceAt: null }, due), null)
    assert.equal(makeDue({ ...delivered, stripeDisputeBlocked: true }, due), null)
    const payable = makeDue(delivered, due)
    assert.ok(payable)
    assert.equal(matches(payable, rules.payoutStartFilter(new Date(+due - 1))), false)
    assert.equal(matches(payable, rules.payoutStartFilter(due)), true)
    assert.equal(matches({ ...payable, stripeDisputeBlocked: true }, rules.payoutStartFilter(due)), false)
  })
  test("door claim window remains open through the entire 72h protection period", () => {
    const delivered = transferOrder({ eventEndsAt: end, status: "delivered" })
    assert.equal(canOpenClaim(delivered, "ticket_invalid", new Date(+due - 1)), true)
    assert.equal(canOpenClaim(delivered, "ticket_invalid", new Date(+due + 1)), false)
  })
})

describe("resale-only route boundaries", () => {
  const { isHiddenPrimaryPage, isDisabledPrimaryApi } = load("lib/resaleOnlyRoutes.ts")
  test("legacy storefront and new order paths close, historical refund/support paths remain", () => {
    for (const path of ["/events", "/events/example", "/para-productores", "/dashboard/events/new"]) assert.ok(isHiddenPrimaryPage(path))
    for (const path of ["/resale", "/resale/sell", "/tickets", "/dashboard/admin/resale-verification"]) assert.equal(isHiddenPrimaryPage(path), false)
    for (const path of ["/api/checkout", "/api/checkout/reserve", "/api/mobile/checkout", "/api/promoter/events", "/api/resale/listings"]) assert.ok(isDisabledPrimaryApi(path, "POST"))
    for (const path of ["/api/stripe/webhook", "/api/orders/id/refund", "/api/promoter/events/id/cancel", "/api/checkout/status", "/api/mobile/resale/external-listings", "/api/mobile/resale/external-listings/id/checkout"]) assert.equal(isDisabledPrimaryApi(path, "POST"), false)
    assert.equal(isDisabledPrimaryApi("/api/resale/listings/id", "DELETE"), false)
  })
})

describe("reviewed transfer and passive buyer confirmation (new contract)", () => {
  const end = new Date(+start + 4 * HOUR)
  const due = new Date(+end + 72 * HOUR)
  const evidenceAt = sentAt
  const reviewed = transferOrder({
    status: "transfer_sent", eventEndsAt: end, payoutEligibleAt: due,
    transferReviewRequired: true, transferReviewStatus: "approved",
    sellerEvidenceAt: evidenceAt, buyerApprovedNoticeAt: new Date(+start - HOUR),
    buyerApprovedNoticeDeliveredAt: new Date(+start - HOUR),
    confirmationRequiredAt: sentAt,
  })
  test("approved completed proof and buyer notice unlock payout without buyer confirmation only at deadline", () => {
    assert.equal(reviewed.buyerConfirmedAt, null)
    assert.equal(makeDue(reviewed, new Date(+due - 1)), null)
    const payable = makeDue(reviewed, due)
    assert.ok(payable)
    assert.ok(markPaid(payable, due))
    assert.equal(payable.buyerConfirmedAt, null)
  })
  test("pending, sent-only, rejected, missing notice or missing evidence block even confirmed buyers", () => {
    for (const patch of [
      { transferReviewStatus: "pending" }, { transferReviewStatus: "sent_only" },
      { transferReviewStatus: "rejected" }, { buyerApprovedNoticeAt: null }, { buyerApprovedNoticeDeliveredAt: null },
      { sellerEvidenceAt: null }, { stripeDisputeBlocked: true }, { refundStartedAt: sentAt },
    ]) {
      const order = { ...reviewed, status: "delivered", buyerConfirmedAt: sentAt, ...patch }
      assert.equal(makeDue(order, due), null)
      assert.equal(markPaid({ ...order, status: "payout_due" }, due), null)
    }
  })
  test("buyer silence is not a claim on new orders; overdue unapproved proof requires review", () => {
    assert.equal(openReview(reviewed, due), null)
    assert.equal(matches(reviewed, rules.overdueTransferProofFilter(due)), false)
    assert.equal(matches({ ...reviewed, transferReviewStatus: "sent_only" }, rules.overdueTransferProofFilter(due)), true)
  })
  test("approved proof whose buyer email never arrives goes to an admin, not into silence", () => {
    const overdue = rules.overdueTransferProofFilter(due)
    const unsent = { ...reviewed, transferReviewedAt: new Date(+due - 25 * HOUR), buyerApprovedNoticeAt: null, buyerApprovedNoticeDeliveredAt: null }
    assert.equal(makeDue(unsent, due), null)
    assert.equal(matches(unsent, overdue), true)
    // Sent, but the provider never confirmed it.
    assert.equal(matches({ ...unsent, buyerApprovedNoticeAt: sentAt, buyerApprovedNoticeDeliveryStatus: "queued" }, overdue), true)
    // Just approved: the email still has a day to arrive.
    assert.equal(matches({ ...unsent, transferReviewedAt: new Date(+due - HOUR) }, overdue), false)
    assert.equal(matches({ ...unsent, buyerApprovedNoticeDeliveryStatus: "bounced", transferReviewedAt: new Date(+due - HOUR) }, overdue), true)
    // Before the protection deadline nothing changes.
    assert.equal(matches(unsent, rules.overdueTransferProofFilter(new Date(+due - 1))), false)
  })
  test("an admin decision replaces an undelivered email, never an unapproved proof", () => {
    const decided = {
      ...reviewed, status: "delivered", claim: { state: "resolved_seller", openedBy: "rules" },
      buyerApprovedNoticeAt: null, buyerApprovedNoticeDeliveredAt: null,
    }
    assert.equal(makeDue(decided, due), null)
    const waived = { ...decided, buyerNoticeWaivedAt: due }
    assert.equal(makeDue(waived, new Date(+due - 1)), null)
    const payable = makeDue(waived, due)
    assert.ok(payable)
    assert.ok(markPaid(payable, due))
    for (const patch of [
      { transferReviewStatus: "pending" }, { transferReviewStatus: "rejected" },
      { sellerEvidenceAt: null }, { refundStartedAt: sentAt }, { stripeDisputeBlocked: true },
    ]) assert.equal(makeDue({ ...waived, ...patch }, due), null)
  })
  test("a claim decided before the proof was approved comes back if the email then fails", () => {
    const again = rules.undeliveredNoticeAfterDecisionFilter(due)
    const bounced = {
      ...reviewed, status: "delivered", claim: { state: "resolved_seller" },
      transferReviewedAt: new Date(+due - HOUR), buyerNoticeWaivedAt: null,
      buyerApprovedNoticeDeliveredAt: null, buyerApprovedNoticeDeliveryStatus: "bounced",
    }
    assert.equal(matches(bounced, again), true)
    for (const patch of [
      { buyerNoticeWaivedAt: due }, { buyerApprovedNoticeDeliveredAt: sentAt }, { transferReviewStatus: "pending" },
      { claim: { state: "resolved_buyer" } }, { refundStartedAt: sentAt },
    ]) assert.equal(matches({ ...bounced, ...patch }, again), false)
  })
  // Reported before the seller sent anything, then decided for the seller.
  const early = new Date(+start - 48 * HOUR)
  const unsent = {
    ...reviewed, status: "claim_open", transferReviewStatus: null, transferSentAt: null,
    sellerEvidenceAt: null, buyerApprovedNoticeAt: null, buyerApprovedNoticeDeliveredAt: null,
    claim: { state: "needs_review", openedBy: "buyer", decidedAt: null },
  }
  const resume = (order, now) => update(order, { ...rules.openClaimDecisionFilter(ID), ...rules.NO_TRANSFER_PROOF }, {
    status: "awaiting_transfer", transferDeadlineAt: resumedTransferDeadlineAt(now, start),
    "claim.state": "resolved_seller", "claim.decidedAt": now,
  })
  test("an early report decided for the seller lets the sale go on instead of getting stuck", () => {
    const resumed = resume(unsent, early)
    assert.ok(resumed)
    assert.equal(+resumed.transferDeadlineAt, +early + 24 * HOUR)
    // The seller can send it now, and is only paid once the proof is approved.
    assert.equal(matches(resumed, rules.markSentFilter(ID, SELLER, new Date(+early + HOUR))), true)
    assert.equal(makeDue(resumed, due), null)
    // Too late: not any more, and the buyer can be refunded.
    assert.equal(matches(resumed, rules.markSentFilter(ID, SELLER, new Date(+early + 25 * HOUR))), false)
    assert.equal(matches(resumed, rules.refundLockFilter(ID, { status: "awaiting_transfer" })), true)
    // Proof already uploaded, or a refund under way: this path does not apply.
    assert.equal(resume({ ...unsent, sellerEvidenceAt: early }, early), null)
    assert.equal(resume({ ...unsent, refundStartedAt: early }, early), null)
    assert.equal(resume({ ...unsent, transferReviewRequired: false }, early), null)
  })
  test("the new deadline always leaves the seller time to act", () => {
    assert.equal(+resumedTransferDeadlineAt(new Date(+start - 5 * HOUR), start), +start - HOUR / 2)
    for (const at of [+start - HOUR, +start, +start + 10 * HOUR]) {
      assert.equal(+resumedTransferDeadlineAt(new Date(at), start), at + 24 * HOUR)
    }
  })
  test("the buyer can report again about a ticket sent after the first decision, once", () => {
    const resumed = resume(unsent, early)
    assert.equal(canOpenClaim(resumed, "transfer_not_received", early), false)
    const sent = { ...resumed, status: "transfer_sent", transferSentAt: new Date(+early + HOUR) }
    assert.equal(canOpenClaim(sent, "transfer_not_received", start), true)
    assert.equal(matches(sent, rules.openClaimFilter(ID, BUYER, "transfer_sent", early)), true)
    // Decided again in the meantime, or no earlier report expected.
    assert.equal(matches(sent, rules.openClaimFilter(ID, BUYER, "transfer_sent", start)), false)
    assert.equal(matches(sent, rules.openClaimFilter(ID, BUYER, "transfer_sent")), false)
    const second = { ...sent, claim: { ...sent.claim, decidedAt: start } }
    assert.equal(canOpenClaim(second, "transfer_not_received", start), false)
  })
  test("a sale won by the seller but still without good proof goes back to an admin", () => {
    const again = rules.unprovenAfterDecisionFilter(due)
    const won = { ...reviewed, status: "delivered", transferReviewStatus: null, claim: { state: "resolved_seller", decidedAt: sentAt } }
    assert.equal(matches(won, again), true)
    const rejected = { ...won, transferReviewStatus: "rejected", transferReviewedAt: sentAt }
    assert.equal(matches(rejected, again), true)
    for (const patch of [
      { transferReviewStatus: "approved" }, { transferReviewStatus: "pending" }, { refundStartedAt: sentAt },
      { claim: { state: "resolved_seller", decidedAt: new Date(+due - HOUR) } }, { claim: null },
      { transferReviewedAt: new Date(+due - HOUR) },
    ]) assert.equal(matches({ ...rejected, ...patch }, again), false, JSON.stringify(patch))
    assert.equal(matches(won, rules.unprovenAfterDecisionFilter(new Date(+due - 1))), false)
  })
  test("admin review is bound to the evidence revision and frozen orders cannot be approved", () => {
    const pending = { ...reviewed, transferReviewStatus: "pending" }
    assert.equal(matches(pending, rules.reviewTransferProofFilter(ID, evidenceAt)), true)
    assert.equal(matches(pending, rules.reviewTransferProofFilter(ID, new Date(+evidenceAt - 1))), false)
    assert.equal(matches({ ...pending, status: "claim_open" }, rules.reviewTransferProofFilter(ID, evidenceAt)), false)
    assert.equal(matches({ ...pending, refundStartedAt: evidenceAt }, rules.reviewTransferProofFilter(ID, evidenceAt)), false)
    assert.equal(matches(reviewed, rules.reviewTransferProofFilter(ID, evidenceAt)), false)
  })
  test("only seller can resubmit rejected or sent-only proof, never approved or pending proof", () => {
    const rejected = { ...reviewed, transferReviewStatus: "rejected" }
    assert.equal(matches(rejected, rules.resubmitTransferProofFilter(ID, SELLER)), true)
    assert.equal(matches(rejected, rules.resubmitTransferProofFilter(ID, BUYER)), false)
    assert.equal(matches(reviewed, rules.resubmitTransferProofFilter(ID, SELLER)), false)
    assert.equal(matches({ ...rejected, transferReviewStatus: "pending" }, rules.resubmitTransferProofFilter(ID, SELLER)), false)
  })
  test("buyer can dispute nonreceipt even if silence or confirmation after event, until cutoff", () => {
    assert.equal(canOpenClaim(reviewed, "transfer_not_received", new Date(+due - 1)), true)
    assert.equal(canOpenClaim({ ...reviewed, buyerConfirmedAt: sentAt, status: "delivered" }, "ticket_invalid", new Date(+due - 1)), true)
    assert.equal(canOpenClaim(reviewed, "transfer_not_received", due), false)
    const claimed = update(reviewed, rules.openClaimFilter(ID, BUYER, "transfer_sent"), { status: "claim_open" })
    assert.equal(makeDue(claimed, due), null)
  })
  test("notice jobs require a paid order, correct state and unique retry lease", () => {
    const now = paidAt
    const awaiting = transferOrder({ transferReviewRequired: true })
    const seller = rules.orderNoticeFilter("sellerPaid", now)
    assert.equal(matches(awaiting, seller), true)
    assert.equal(matches({ ...awaiting, paidAt: null }, seller), false)
    assert.equal(matches({ ...awaiting, sellerPaidNoticeAt: now }, seller), false)
    assert.equal(matches({ ...awaiting, sellerPaidNoticeAttemptAt: now }, seller), false)
    assert.equal(matches({ ...awaiting, sellerPaidNoticeAttemptAt: new Date(+now - 11 * MINUTE) }, seller), true)
    const buyer = rules.orderNoticeFilter("buyerApproved", now)
    assert.equal(matches({ ...reviewed, buyerApprovedNoticeAt: null }, buyer), true)
    assert.equal(matches({ ...reviewed, buyerApprovedNoticeAt: null, transferReviewStatus: "sent_only" }, buyer), false)
    assert.equal(matches({ ...reviewed, buyerApprovedNoticeAt: null, status: "refunded" }, buyer), false)
  })
})
