// In-app notifications: who is told what as a sale, a listing or a support
// ticket moves, when a thing to do closes, and the texts in every language.
// No DB, credentials or network needed. Run: npm run test:notifications
import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const ts = require("typescript")
const { createTranslator } = require("use-intl/core")
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const cache = new Map()

function load(file, fakes = {}) {
  if (cache.has(file)) return cache.get(file)
  const compiled = { exports: {} }
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  })
  new Function("module", "exports", "require", outputText)(compiled, compiled.exports, name => {
    if (name in fakes) return fakes[name]
    if (name === "server-only") return {}
    if (name.startsWith("@/")) return load(`${name.slice(2)}.ts`, fakes)
    return name.startsWith("./") ? load(path.join(path.dirname(file), `${name}.ts`), fakes) : require(name)
  })
  cache.set(file, compiled.exports)
  return compiled.exports
}

const { planNotifications, STALE_NEWS_MS } = load("lib/notifications/plan.ts")
const { resaleOrderNotifications } = load("lib/notifications/subjects/resaleOrder.ts")
const { resaleListingNotifications } = load("lib/notifications/subjects/resaleListing.ts")
const { supportTicketNotifications } = load("lib/notifications/subjects/supportTicket.ts")
const { RESALE_NOTIFICATION_TYPES } = load("lib/notifications/types/resale.ts")

const HOUR = 3600000
const T0 = new Date("2027-01-10T18:00:00Z")
const after = hours => new Date(T0.getTime() + hours * HOUR)
const LISTING = { eventName: "Noche de Rock", timeZone: "America/Mexico_City" }

// An inbox in memory, using the real planner. Two admins.
function inbox() {
  const rows = []
  return {
    rows,
    apply(desired, now) {
      const personal = desired.flatMap(({ to, ...item }) =>
        (to === "admins" ? ["admin1", "admin2"] : to === "staff" ? ["admin1", "admin2", "rep1"] : [to])
          .map(userId => ({ ...item, userId })))
      const plan = planNotifications(personal, rows, now)
      for (const item of plan.inserts) {
        rows.push({
          id: String(rows.length), readAt: null, resolvedAt: null, dueAt: null, params: {},
          ...item, action: Boolean(item.action), at: item.at ?? now,
        })
      }
      for (const { id, set } of plan.updates) Object.assign(rows[Number(id)], set)
      return plan.inserts.length + plan.updates.length
    },
    todo: userId => rows.filter(row => row.userId === userId && row.action && !row.resolvedAt).map(row => row.type),
    types: userId => rows.filter(row => row.userId === userId).map(row => row.type),
  }
}

const paid = (change = {}) => ({
  _id: "a".repeat(24), buyerId: "buyer", sellerId: "seller", status: "awaiting_transfer",
  deliveryMethod: "platform_transfer", currency: "MXN", buyerTotal: 166500, sellerProceeds: 142500,
  eventStartsAt: after(200), paidAt: T0, transferDeadlineAt: after(24), transferSentAt: null,
  buyerConfirmedAt: null, qrReleasedAt: null, payoutEligibleAt: after(275), paidOutAt: null,
  refundStartedAt: null, refundedAt: null, refundReason: null, transferReviewRequired: true,
  transferReviewStatus: null, claim: null, ...change,
})

test("an unpaid checkout tells nobody anything", () => {
  assert.deepEqual(resaleOrderNotifications(paid({ paidAt: null, status: "pending_payment" }), LISTING, T0), [])
})

test("a whole sale: every step hands the next thing to do to the right person", () => {
  const box = inbox()
  const order = paid()
  const step = (change, now) => {
    Object.assign(order, change)
    box.apply(resaleOrderNotifications(order, LISTING, now), now)
    // The same call again (a webhook replay, the job) changes nothing.
    assert.equal(box.apply(resaleOrderNotifications(order, LISTING, now), now), 0)
  }

  step({}, T0)
  assert.deepEqual(box.todo("seller"), ["sellerSold"])
  assert.deepEqual(box.todo("buyer"), [])
  assert.ok(box.types("buyer").includes("buyerPaid"))

  // Reading it does not make it go away.
  box.rows.find(row => row.type === "sellerSold").readAt = after(1)
  step({}, after(1))
  assert.deepEqual(box.todo("seller"), ["sellerSold"])

  // Three hours before the deadline it comes back, unread.
  step({}, after(21.5))
  assert.deepEqual(box.todo("seller"), ["sellerTransferReminder"])
  assert.equal(box.rows.find(row => row.name === "seller:transfer").readAt, null)

  step({ status: "transfer_sent", transferSentAt: after(22), sellerEvidenceAt: after(22), transferReviewStatus: "pending" }, after(22))
  assert.deepEqual(box.todo("seller"), [])
  assert.deepEqual(box.todo("buyer"), ["buyerTransferSent"])
  assert.deepEqual([box.todo("admin1"), box.todo("admin2")], [["adminProofReview"], ["adminProofReview"]])

  // One admin sends the proof back: closed for both, and the seller's turn again.
  step({ transferReviewStatus: "rejected", transferReviewNote: "Name is cut off", transferReviewedAt: after(23) }, after(23))
  assert.deepEqual([box.todo("admin1"), box.todo("admin2"), box.todo("buyer")], [[], [], []])
  assert.deepEqual(box.todo("seller"), ["sellerProofRejected"])

  // Uploaded again: the admins' item reopens, unread.
  step({ transferReviewStatus: "pending", transferReviewNote: null, transferReviewedAt: null, transferSentAt: after(24), sellerEvidenceAt: after(24) }, after(24))
  assert.deepEqual(box.todo("admin2"), ["adminProofReview"])
  assert.equal(box.rows.find(row => row.userId === "admin2").readAt, null)

  step({ transferReviewStatus: "approved", transferReviewedAt: after(25) }, after(25))
  assert.deepEqual(box.todo("admin1"), [])
  assert.deepEqual(box.todo("buyer"), ["buyerTransferApproved"])

  step({ status: "delivered", buyerConfirmedAt: after(26) }, after(26))
  assert.deepEqual(box.todo("buyer"), [])
  assert.ok(box.types("seller").includes("sellerBuyerConfirmed"))

  step({ status: "payout_due" }, after(276))
  step({ status: "paid_out", paidOutAt: after(277) }, after(277))
  assert.ok(box.types("seller").includes("sellerPaidOut"))
  for (const person of ["buyer", "seller", "admin1", "admin2"]) assert.deepEqual(box.todo(person), [])
})

test("a problem: seller replies, admin decides, buyer is refunded", () => {
  const box = inbox()
  const order = paid({ status: "transfer_sent", transferSentAt: T0, sellerEvidenceAt: T0, transferReviewStatus: "approved", transferReviewedAt: T0 })
  const step = (change, now) => {
    Object.assign(order, change)
    box.apply(resaleOrderNotifications(order, LISTING, now), now)
  }
  step({}, T0)
  const claim = {
    state: "awaiting_seller", openedBy: "buyer", openedAt: after(1), sellerRespondedAt: null,
    sellerResponseDeadlineAt: after(49), decidedAt: null,
  }
  step({ status: "claim_open", claim }, after(1))
  assert.deepEqual(box.todo("buyer"), [])
  assert.deepEqual(box.todo("seller"), ["sellerClaimReply"])
  assert.equal(box.rows.find(row => row.type === "sellerClaimReply").dueAt.getTime(), after(49).getTime())
  assert.deepEqual(box.todo("admin1"), [])

  step({ claim: { ...claim, state: "needs_review", sellerRespondedAt: after(2) } }, after(2))
  assert.deepEqual(box.todo("seller"), [])
  assert.deepEqual(box.todo("admin1"), ["adminClaimReview"])

  step({ claim: { ...claim, state: "resolved_buyer", decidedAt: after(3) }, refundStartedAt: after(3), refundReason: "claim_decided_for_buyer" }, after(3))
  assert.deepEqual(box.todo("admin1"), [])
  assert.ok(box.types("seller").includes("sellerClaimLost"))
  assert.ok(box.types("buyer").includes("buyerRefundStarted"))

  step({ stripeRefundId: "re_1", stripeRefundStatus: "failed" }, after(4))
  assert.deepEqual(box.todo("admin2"), ["adminRefundFailed"])
  step({ stripeRefundStatus: "succeeded", status: "refunded", refundedAt: after(5) }, after(5))
  assert.deepEqual(box.todo("admin2"), [])
  // One refund notice that moves on, not two.
  assert.equal(box.rows.filter(row => row.name === "buyer:refund").length, 1)
  assert.ok(box.types("buyer").includes("buyerRefunded"))
})

test("a payment that came too late never mentions a sale to the seller", () => {
  const list = resaleOrderNotifications(
    paid({ status: "claim_open", refundStartedAt: T0, refundReason: "reservation_expired", transferDeadlineAt: null }), LISTING, T0)
  assert.deepEqual(list.map(item => [item.to, item.type]), [["buyer", "buyerRefundStarted"]])
})

test("a bank dispute freezes the ticket steps and asks the admins to answer it", () => {
  const box = inbox()
  const order = paid({ stripeDisputeBlocked: true, stripeDisputeId: "dp_1", stripeDisputeStatus: "needs_response" })
  box.apply(resaleOrderNotifications(order, LISTING, T0), T0)
  assert.deepEqual(box.todo("seller"), [])
  assert.deepEqual(box.todo("admin1"), ["adminDispute"])
  order.stripeDisputeStatus = "under_review"
  box.apply(resaleOrderNotifications(order, LISTING, after(1)), after(1))
  assert.deepEqual(box.todo("admin1"), [])
})

test("a payout stopped by the seller's account asks the seller, any other the admins", () => {
  const due = { status: "payout_due", transferReviewStatus: "approved", transferReviewedAt: T0, buyerConfirmedAt: T0 }
  const who = payoutError => resaleOrderNotifications(paid({ ...due, payoutError }), LISTING, T0)
    .filter(item => item.action).map(item => [item.to, item.type])
  assert.deepEqual(who("seller_payout_account_not_ready"), [["seller", "sellerPayoutBlocked"]])
  assert.deepEqual(who("balance_insufficient"), [["admins", "adminPayoutFailed"]])
  assert.deepEqual(who(null), [])
})

test("private details stay out of notifications", () => {
  const list = resaleOrderNotifications(
    paid({ transferRecipientEmail: "buyer@example.com", claim: { state: "awaiting_seller", description: "private", openedAt: T0, openedBy: "buyer", sellerResponseDeadlineAt: after(48) }, status: "claim_open" }),
    LISTING, T0)
  assert.doesNotMatch(JSON.stringify(list), /example\.com|private/)
})

test("a listing: review, approval with other admins cleared, rejection, removal", () => {
  const box = inbox()
  const listing = {
    _id: "b".repeat(24), sellerId: "seller", status: "pending_review", createdAt: T0,
    event: { name: "Noche de Rock", startsAt: after(100) },
    verification: { status: "pending", submittedAt: T0, reviewedAt: null, reason: null },
  }
  const now = (change, at) => box.apply(resaleListingNotifications({ ...listing, ...change }, "America/Mexico_City", at), at)
  now({}, T0)
  assert.deepEqual(box.todo("admin1"), ["adminListingReview"])
  now({ status: "active", verification: { ...listing.verification, status: "approved", reviewedAt: after(1) } }, after(1))
  assert.deepEqual([box.todo("admin1"), box.todo("admin2")], [[], []])
  assert.deepEqual(box.types("seller"), ["sellerListingApproved"])
  now({ status: "removed", verification: { ...listing.verification, status: "approved", reviewedAt: after(1) }, removal: { reason: "Event moved", removedAt: after(2) } }, after(2))
  assert.deepEqual(box.types("seller"), ["sellerListingApproved", "sellerListingRemoved"])

  const rejected = resaleListingNotifications({ ...listing, status: "rejected", verification: { status: "rejected", submittedAt: T0, reviewedAt: T0, reason: "Blurry" } }, "UTC", T0)
  assert.equal(rejected[0].params.note, "Blurry")
  // Too close to the start to be sold: nothing left to review.
  assert.deepEqual(resaleListingNotifications(listing, "UTC", after(99.5)), [])
})

test("support: whoever is waited for has the thing to do; internal notes stay internal", () => {
  const box = inbox()
  const ticket = { _id: "c".repeat(24), ticketNumber: "TT-1", subject: "Where is my refund?", status: "open", createdById: "customer", assignedToId: null, createdAt: T0 }
  const step = (change, last, at) => { Object.assign(ticket, change); return box.apply(supportTicketNotifications(ticket, last), at) }
  step({}, { customerAt: T0, staffAt: null }, T0)
  assert.deepEqual([box.todo("admin1"), box.todo("rep1")], [["staffTicketWaiting"], ["staffTicketWaiting"]])
  // Assigned: only that person's job now.
  step({ assignedToId: "rep1" }, { customerAt: T0, staffAt: null }, after(1))
  assert.deepEqual([box.todo("admin1"), box.todo("rep1")], [[], ["staffTicketWaiting"]])
  // An internal note is not a reply: nothing changes for anyone.
  assert.equal(step({}, { customerAt: T0, staffAt: null }, after(2)), 0)
  step({ status: "waiting_on_customer" }, { customerAt: T0, staffAt: after(3) }, after(3))
  assert.deepEqual(box.todo("rep1"), [])
  assert.deepEqual(box.types("customer"), ["supportReplied"])
  // The customer answers: open again, unread again.
  step({ status: "waiting_on_support" }, { customerAt: after(4), staffAt: after(3) }, after(4))
  assert.deepEqual(box.todo("rep1"), ["staffTicketWaiting"])
  assert.equal(box.rows.find(row => row.userId === "rep1").readAt, null)
  step({ status: "resolved", resolvedAt: after(5) }, { customerAt: after(4), staffAt: after(3) }, after(5))
  assert.equal(step({ status: "closed", closedAt: after(6) }, { customerAt: after(4), staffAt: after(3) }, after(6)), 0)
})

test("the first run announces open work from before, not old news", () => {
  const old = new Date(T0.getTime() + STALE_NEWS_MS + HOUR)
  const { inserts } = planNotifications([
    { userId: "u", name: "news", type: "buyerPaid", href: "/", at: T0 },
    { userId: "u", name: "todo", type: "sellerSold", href: "/", at: T0, action: true },
  ], [], old)
  assert.deepEqual(inserts.map(item => item.name), ["todo"])
})

test("someone who is no longer an admin loses the open item", () => {
  const stored = [{ id: "1", userId: "former", name: "x", type: "adminProofReview", href: "/", params: {}, at: T0, readAt: null, action: true, dueAt: null, resolvedAt: null }]
  assert.ok(planNotifications([], stored, T0).updates[0].set.resolvedAt)
})

test("every resale notification has its text in every language", () => {
  const texts = Object.fromEntries(["en", "es-MX", "pt-BR"].map(locale =>
    [locale, JSON.parse(fs.readFileSync(path.join(root, `messages/ui/noticesResale.${locale}.json`), "utf8"))]))
  const values = {
    event: "Rock {1} 'n' Roll", deadlineAt: "D", payoutAt: "P", startsAt: "S", amount: "MXN 1", note: "N <b>",
    reason: "R", number: "TT-1", subject: "Q",
  }
  for (const [locale, messages] of Object.entries(texts)) {
    assert.deepEqual(Object.keys(messages.NoticesResale).sort(), Object.keys(RESALE_NOTIFICATION_TYPES).sort(), locale)
    for (const has of ["yes", "no"]) {
      const t = createTranslator({ locale, messages, namespace: "NoticesResale", onError: error => { throw error } })
      for (const [type, info] of Object.entries(RESALE_NOTIFICATION_TYPES)) {
        assert.deepEqual(Object.keys(messages.NoticesResale[type]), Object.keys(texts.en.NoticesResale[type]), `${locale} ${type}`)
        if (info.tone === "action") assert.ok(messages.NoticesResale[type].cta, `${type} needs a button text`)
        for (const part of Object.keys(messages.NoticesResale[type])) {
          const text = t(`${type}.${part}`, { ...values, hasNote: has, hasDeadlineAt: has })
          assert.ok(text && !text.includes("select") && !text.includes("undefined"), text)
        }
      }
    }
  }
})
