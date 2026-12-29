// In-app notifications outside resale: events, tickets, refunds, producer
// money, teams, TockCredit and TockMission. Who is told what, when a thing to
// do closes, and the texts in every language.
// No DB, credentials or network needed. Run:
// node --test scripts/test-notifications-platform.mjs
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

const { planNotifications } = load("lib/notifications/plan.ts")
const rules = load("lib/notifications/subjects/platformRules.ts")
const { PLATFORM_NOTIFICATION_TYPES } = load("lib/notifications/types/platform.ts")

const HOUR = 3600000
const T0 = new Date("2027-01-10T18:00:00Z")
const after = hours => new Date(T0.getTime() + hours * HOUR)
const ID = letter => letter.repeat(24)
const LABEL = { name: "Noche de Rock", timeZone: "America/Mexico_City" }
const OPEN = { primary: true, tockmission: true }
const RESALE_ONLY = { primary: false, tockmission: false }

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

const sent = list => list.map(item => [item.to, item.type])
// Applies it twice: a webhook replay or the job must change nothing.
function step(box, list, now) {
  box.apply(list, now)
  assert.equal(box.apply(list, now), 0)
}

const event = (change = {}) => ({
  _id: ID("e"), promoterId: "promoter", status: "pending_review", startsAt: after(500), submittedAt: T0,
  publishedAt: null, reviewedAt: null, reviewedBy: null, rejectionReason: null, cancelledAt: null,
  cancelledBy: null, cancellationReason: null, cancellationRequestedAt: null, cancellationRequestReason: null,
  ...change,
})
const eventNotices = (change, now = T0, holders = [], features = OPEN) =>
  rules.eventNotifications(event(change), LABEL, holders, features, now)

test("an event: sent back, fixed, sent again, published", () => {
  const box = inbox()
  step(box, eventNotices({}), T0)
  assert.deepEqual([box.todo("admin1"), box.todo("admin2")], [["adminEventReview"], ["adminEventReview"]])
  assert.equal(box.rows[0].dueAt.getTime(), after(500).getTime())

  step(box, eventNotices({ status: "rejected", reviewedAt: after(1), reviewedBy: "admin1", rejectionReason: "Add a photo" }), after(1))
  assert.deepEqual([box.todo("admin1"), box.todo("admin2")], [[], []])
  assert.deepEqual(box.todo("promoter"), ["eventRejected"])

  step(box, eventNotices({ submittedAt: after(2) }), after(2))
  assert.deepEqual(box.todo("promoter"), [])
  assert.deepEqual(box.todo("admin2"), ["adminEventReview"])
  assert.equal(box.rows.find(row => row.userId === "admin2").readAt, null)

  step(box, eventNotices({ status: "published", publishedAt: after(3), reviewedAt: after(3), reviewedBy: "admin1" }), after(3))
  assert.deepEqual([box.todo("admin1"), box.todo("promoter")], [[], []])
  assert.deepEqual(box.types("promoter"), ["eventPublished"])
})

test("an event nobody has to review, or the promoter published, stays quiet", () => {
  assert.deepEqual(eventNotices({ status: "draft" }), [])
  assert.deepEqual(eventNotices({ startsAt: after(-1) }), [])
  assert.deepEqual(eventNotices({ status: "published", publishedAt: T0, reviewedBy: "promoter" }), [])
})

test("a cancellation request, then the cancellation reaches ticket holders", () => {
  const box = inbox()
  const asked = { status: "paused", cancellationRequestedAt: T0, cancellationRequestReason: "Venue closed" }
  step(box, eventNotices(asked), T0)
  assert.deepEqual(box.todo("admin1"), ["adminEventCancellation"])
  step(box, eventNotices({ status: "cancelled", cancelledAt: after(1), cancelledBy: "admin1", cancellationReason: "Venue closed" }, after(1), ["fan1", "fan2"]), after(1))
  assert.deepEqual(box.todo("admin1"), [])
  assert.deepEqual([box.types("fan1"), box.types("fan2"), box.types("promoter")],
    [["eventCancelled"], ["eventCancelled"], ["eventCancelledPromoter"]])
  // Cancelled by the promoter: no news for them.
  assert.deepEqual(sent(eventNotices({ status: "cancelled", cancelledAt: T0, cancelledBy: "promoter" }, T0, ["fan1"])), [["fan1", "eventCancelled"]])
})

test("a new date is announced once per date, and only while it is the date", () => {
  const id = rules.rescheduleSubjectId(ID("e"), after(600))
  const change = rules.parseRescheduleSubjectId(id)
  assert.deepEqual(change, { eventId: ID("e"), startsAt: after(600).getTime() })
  assert.equal(rules.parseRescheduleSubjectId("nonsense"), null)
  const notices = moved => rules.rescheduleNotifications(
    event({ status: "published", ...moved }), change.startsAt, LABEL, ["fan1"], OPEN)
  assert.deepEqual(sent(notices({ startsAt: after(600) })), [["fan1", "eventRescheduled"], ["promoter", "eventRescheduledPromoter"]])
  assert.deepEqual(notices({ startsAt: after(700) }), [])
  assert.deepEqual(notices({ startsAt: after(600), status: "cancelled" }), [])
})

test("a paid order tells the buyer and the promoter; an unpaid one nobody", () => {
  const order = {
    _id: ID("a"), customerId: "fan1", promoterId: "promoter", paidAt: T0, subtotal: 100000, currency: "MXN",
    items: [{ quantity: 2 }, { quantity: 1 }],
  }
  const list = rules.ticketOrderNotifications(order, { ...LABEL, cancelled: false })
  assert.deepEqual(sent(list), [["fan1", "orderPaid"], ["promoter", "ticketsSold"]])
  assert.equal(list[0].href, `/orders/${ID("a")}`)
  assert.equal(list[0].params.quantity, 3)
  assert.equal(list[1].params.amount, 100000)
  assert.deepEqual(rules.ticketOrderNotifications({ ...order, paidAt: null }, { ...LABEL, cancelled: false }), [])
  assert.deepEqual(rules.ticketOrderNotifications(order, { ...LABEL, cancelled: true }), [])
})

const refund = (change = {}) => ({
  _id: ID("b"), orderId: ID("a"), customerId: "fan1", promoterId: "promoter", currency: "MXN", amount: 50000,
  ticketSubtotal: 50000, taxAmount: 0, serviceFeeAmount: 0, commissionRefund: 5000, status: "requested",
  requiresRecovery: false, reviewNote: null, requestedAt: T0, rejectedAt: null, completedAt: null, failedAt: null,
  ...change,
})
const refundNotices = (change, now = T0, replaced = false) =>
  rules.ticketRefundNotifications(refund(change), { ...LABEL, startsAt: after(500) }, replaced, now)

test("a refund: asked, approved, failed at Stripe, then done", () => {
  const box = inbox()
  step(box, refundNotices({}), T0)
  assert.deepEqual([box.todo("admin1"), box.todo("admin2")], [["adminTicketRefundReview"], ["adminTicketRefundReview"]])
  step(box, refundNotices({ status: "approved" }, after(1)), after(1))
  assert.deepEqual([box.todo("admin1"), box.todo("admin2")], [[], []])
  step(box, refundNotices({ status: "failed", failedAt: after(2) }, after(2)), after(2))
  assert.deepEqual(box.todo("admin1"), ["adminTicketRefundFailed"])
  assert.deepEqual(box.types("fan1"), ["refundDelayed"])
  step(box, refundNotices({ status: "succeeded", completedAt: after(3), requiresRecovery: true }, after(3)), after(3))
  assert.deepEqual(box.todo("admin1"), [])
  // One notice that follows the refund, not two.
  assert.deepEqual(box.types("fan1"), ["refundSucceeded"])
  assert.deepEqual(box.types("promoter"), ["promoterRefundOwed"])
  assert.equal(box.rows.find(row => row.userId === "promoter").params.amount, 45000)
})

test("a refund that is rejected, replaced, or owes nothing", () => {
  const [rejected, ...rest] = refundNotices({ status: "rejected", rejectedAt: T0, reviewNote: " Too late " })
  assert.deepEqual([rejected.to, rejected.type, rejected.params.note, rest.length], ["fan1", "refundRejected", "Too late", 0])
  assert.deepEqual(refundNotices({ status: "failed", failedAt: T0 }, T0, true), [])
  // Withdrawn because the event was cancelled: the event tells them.
  assert.deepEqual(refundNotices({ status: "cancelled" }), [])
  // Cancelled at Stripe, with either spelling.
  for (const status of ["cancelled", "canceled"]) {
    assert.deepEqual(sent(refundNotices({ status, failedAt: T0 })), [["fan1", "refundDelayed"], ["admins", "adminTicketRefundFailed"]])
  }
  assert.deepEqual(sent(refundNotices({ status: "succeeded", completedAt: T0 })), [["fan1", "refundSucceeded"]])
})

test("a card dispute: admins answer it, the promoter hears the result", () => {
  const box = inbox()
  const notices = status => rules.ticketDisputeNotifications(
    { eventId: ID("e"), promoterId: "promoter", amount: 50000, currency: "MXN", status, evidenceDueBy: after(100), createdAt: T0 }, LABEL)
  step(box, notices("needs_response"), T0)
  assert.deepEqual(box.todo("admin1"), ["adminTicketDispute"])
  assert.equal(box.rows.find(row => row.action).dueAt.getTime(), after(100).getTime())
  step(box, notices("under_review"), after(1))
  assert.deepEqual(box.todo("admin1"), [])
  step(box, notices("lost"), after(2))
  assert.deepEqual(box.types("promoter"), ["promoterDisputeOpened", "promoterDisputeLost"])
  assert.equal(notices("won").at(-1).type, "promoterDisputeWon")
})

test("early payouts: review closes for every admin; stuck ones come back", () => {
  const box = inbox()
  const request = {
    _id: "r1", currency: "MXN", requestedAmount: 9000, status: "requested", settlementId: null,
    failureReason: null, requestedAt: T0, reviewedAt: null, rejectedAt: null, completedAt: null,
  }
  const notices = (...changes) => rules.earlyPayoutNotifications(
    changes.map((change, index) => ({ ...request, _id: `r${index + 1}`, ...change })), { id: "promoter", name: "Ana" })
  step(box, notices({}, { currency: "USD" }), T0)
  assert.deepEqual(box.todo("admin2"), ["adminEarlyPayoutReview", "adminEarlyPayoutReview"])
  // A refund cancelled both at once.
  step(box, notices({ status: "cancelled", completedAt: after(1) }, { status: "rejected", rejectedAt: after(1) }), after(1))
  assert.deepEqual(box.todo("admin2"), [])
  assert.deepEqual(box.types("promoter"), ["earlyPayoutCancelled", "earlyPayoutRejected"])

  assert.deepEqual(notices({ status: "processing" }), [])
  assert.deepEqual(sent(notices({ status: "processing", failureReason: "x" })), [["admins", "adminEarlyPayoutStuck"]])
  assert.deepEqual(notices({ status: "processing", failureReason: "x", settlementId: "s" }), [])
})

test("a payout to a promoter: failed, then sent", () => {
  const box = inbox()
  const notices = (change, accountReady) => rules.settlementNotifications({
    promoterId: "promoter", settlementNumber: "S-1", currency: "MXN", transferAmount: 9000, status: "failed",
    failureCode: null, transferredAt: null, ...change,
  }, { name: "Ana", accountReady })
  assert.deepEqual(sent(notices({}, true)), [["admins", "adminSettlementFailed"]])
  assert.equal(notices({ failureCode: "outbound_payment_returned" }, true).length, 2)
  step(box, notices({}, false), T0)
  assert.deepEqual([box.todo("admin1"), box.todo("promoter")], [["adminSettlementFailed"], ["settlementAccountProblem"]])
  step(box, notices({ status: "transferred", transferredAt: after(1) }, true), after(1))
  assert.deepEqual([box.todo("admin1"), box.todo("promoter")], [[], []])
  assert.ok(box.types("promoter").includes("settlementPaid"))
})

test("balance changes and repayments", () => {
  const entry = { promoterId: "promoter", type: "manual_adjustment", amount: -500, currency: "MXN", createdAt: T0 }
  const [debit] = rules.adjustmentNotifications(entry)
  assert.deepEqual([debit.type, debit.params.amount], ["balanceDebited", 500])
  assert.equal(rules.adjustmentNotifications({ ...entry, amount: 500 })[0].type, "balanceCredited")
  assert.deepEqual(rules.adjustmentNotifications({ ...entry, type: "sale" }), [])

  const repayment = status => sent(rules.repaymentNotifications({ promoterId: "promoter", amount: 500, currency: "MXN", status, paidAt: T0 }))
  assert.deepEqual(repayment("succeeded"), [["promoter", "repaymentPaid"]])
  assert.deepEqual(repayment("failed"), [["promoter", "repaymentFailed"]])
  assert.deepEqual(repayment("expired"), [])
})

test("a promoter account: reviewed once, by any admin", () => {
  const box = inbox()
  const notices = (promoterStatus, updatedAt = T0) => rules.promoterNotifications(
    { _id: "promoter", name: "Ana", role: "promoter", promoterStatus, createdAt: T0, updatedAt }, OPEN)
  step(box, notices("pending"), T0)
  assert.deepEqual(box.todo("admin1"), ["adminPromoterReview"])
  step(box, notices("approved", after(1)), after(1))
  assert.deepEqual([box.todo("admin1"), box.types("promoter")], [[], ["promoterApproved"]])
  assert.deepEqual(sent(notices("rejected")), [["promoter", "promoterRejected"]])
})

test("resale of a TicketTock ticket: sold, refunded, and the payout", () => {
  const order = {
    sellerId: "seller", buyerId: "buyer", currency: "MXN", total: 11000, sellerProceeds: null,
    estimatedSellerProceeds: 9000, status: "paid", paidAt: T0, refundedAt: null,
  }
  const notices = (change = {}, stopped = false) => sent(rules.resaleSaleNotifications({ ...order, ...change }, LABEL, stopped))
  assert.deepEqual(notices(), [["buyer", "resaleBought"], ["seller", "resaleSold"]])
  assert.deepEqual(notices({ paidAt: null }), [])
  const refunded = { status: "refunded", refundedAt: after(1) }
  assert.deepEqual(notices(refunded).slice(2), [["buyer", "resaleRefunded"]])
  assert.deepEqual(notices(refunded, true).slice(2), [["buyer", "resaleRefunded"], ["seller", "resaleSaleCancelled"]])

  const payout = change => sent(rules.resellerPayoutNotifications(
    { eventId: ID("e"), sellerId: "seller", currency: "MXN", amount: 9000, status: "failed", failureCount: 1, ...change }, LABEL, 5))
  assert.deepEqual(payout(), [])
  assert.deepEqual(payout({ failureCount: 5 }), [["admins", "adminResalePayoutFailed"]])
  assert.deepEqual(payout({ stripeRefundId: "re_1" }), [["admins", "adminResalePayoutFailed"]])
  assert.deepEqual(payout({ status: "succeeded" }), [["seller", "resalePaidOut"]])
})

test("a team invite: accepted, expired, and no account yet", () => {
  const box = inbox()
  const notices = (change = {}, account = "member", now = T0) => rules.teamMemberNotifications({
    ownerId: "promoter", userId: null, invitedBy: "manager", email: "m@example.com", status: "invited",
    inviteExpiresAt: after(300), updatedAt: T0, ...change,
  }, account, { team: "Foro", member: "Mar" }, OPEN, now)
  assert.deepEqual(notices({}, null), [])
  step(box, notices(), T0)
  assert.deepEqual(box.todo("member"), ["teamInvited"])
  assert.deepEqual(notices({}, "member", after(301)), [])
  step(box, notices({ status: "active", userId: "member", acceptedAt: after(1) }), after(1))
  assert.deepEqual([box.todo("member"), box.types("promoter"), box.types("manager")], [[], ["teamJoined"], ["teamJoined"]])
  step(box, notices({ status: "removed", userId: "member", removedAt: after(2) }), after(2))
  assert.ok(box.types("member").includes("teamRemoved"))
})

test("TockCredit: one notice a price drop, one reminder a month", () => {
  const drop = { key: "tier:100", event: LABEL, amount: 500, currency: "MXN", earnedAt: T0 }
  const list = rules.tockCreditNotifications("fan1", {
    drops: [drop, { ...drop, key: "tier:90" }],
    expiring: [
      { amount: 300, currency: "MXN", expiresAt: new Date("2027-02-20T00:00:00Z") },
      { amount: 200, currency: "MXN", expiresAt: new Date("2027-02-10T00:00:00Z") },
    ],
  }, OPEN)
  assert.deepEqual(list.map(item => item.type), ["tockCreditEarned", "tockCreditEarned", "tockCreditExpiring"])
  assert.equal(new Set(list.map(item => item.name)).size, 3)
  assert.deepEqual([list[2].params.amount, list[2].params.expiresAt], [500, "2027-02-10T00:00:00.000Z"])
})

test("TockMission: joined, available together, held, reversed, withdrawn", () => {
  assert.deepEqual(sent(rules.referralNotifications({ referrerId: "friend", attributedAt: T0 }, OPEN)), [["friend", "referralJoined"]])
  const earning = { _id: "x", currency: "MXN", amount: 100, reversedAmount: 0, releasedAt: T0, heldByAdmin: false, manuallyReversed: false, reversals: [] }
  const notices = (...changes) => rules.referralEarningNotifications(
    "friend", changes.map((change, index) => ({ ...earning, _id: `x${index}`, ...change })), OPEN, after(-72))
  const [available, ...rest] = notices({}, { reversedAmount: 40 })
  assert.deepEqual([available.type, available.params.amount, rest.length], ["referralAvailable", 160, 0])
  assert.deepEqual(notices({ heldByAdmin: true }).map(item => item.type), ["referralHeld"])
  const reversals = [{ amount: 100, createdAt: T0 }]
  assert.deepEqual(notices({ reversedAmount: 100, reversals }).map(item => item.type), ["referralReversed"])
  assert.deepEqual(notices({ releasedAt: null, reversedAmount: 100, reversals }), [])

  const payout = status => sent(rules.referralPayoutNotifications({ referrerId: "friend", status, amount: 100, currency: "MXN", paidAt: T0 }, OPEN))
  assert.deepEqual([payout("processing"), payout("paid"), payout("failed")], [[], [["friend", "referralPaid"]], [["friend", "referralPayoutFailed"]]])
})

test("with ticketing or TockMission closed, nothing links to a closed page", () => {
  const closed = /^\/(events|team|tockmission)|^\/dashboard(\/(events|venues|team)|$)/
  const user = { _id: "promoter", name: "Ana", role: "promoter", createdAt: T0, updatedAt: T0 }
  const member = { ownerId: "promoter", invitedBy: "promoter", userId: "member", status: "active", acceptedAt: T0, updatedAt: T0 }
  const earning = { _id: "x", currency: "MXN", amount: 100, reversedAmount: 0, releasedAt: T0, reversals: [] }
  const list = [
    ...["pending_review", "rejected", "published"].flatMap(status =>
      eventNotices({ status, publishedAt: T0, reviewedAt: T0, reviewedBy: "admin1" }, T0, [], RESALE_ONLY)),
    ...eventNotices({ status: "cancelled", cancelledAt: T0 }, T0, ["fan1"], RESALE_ONLY),
    ...rules.rescheduleNotifications(event({ status: "published" }), after(500).getTime(), LABEL, ["fan1"], RESALE_ONLY),
    ...["pending", "approved", "rejected"].flatMap(promoterStatus => rules.promoterNotifications({ ...user, promoterStatus }, RESALE_ONLY)),
    ...rules.teamMemberNotifications(member, "member", { team: "T", member: "M" }, RESALE_ONLY, T0),
    ...rules.tockCreditNotifications("fan1", { drops: [{ key: "k", event: LABEL, amount: 1, currency: "MXN", earnedAt: T0 }], expiring: [] }, RESALE_ONLY),
    ...rules.referralNotifications({ referrerId: "friend", attributedAt: T0 }, RESALE_ONLY),
    ...rules.referralEarningNotifications("friend", [earning], RESALE_ONLY, after(-72)),
    ...rules.referralPayoutNotifications({ referrerId: "friend", status: "paid", amount: 1, currency: "MXN", paidAt: T0 }, RESALE_ONLY),
  ]
  assert.ok(list.length >= 5)
  for (const item of list) assert.doesNotMatch(item.href, closed, item.type)
})

test("what asks for something is a thing to do, and nothing else is", () => {
  const source = fs.readFileSync(path.join(root, "lib/notifications/subjects/platformRules.ts"), "utf8")
  for (const [type, info] of Object.entries(PLATFORM_NOTIFICATION_TYPES)) {
    // Every type is used by a rule, except those sent with notifyUser().
    const direct = ["accountPasswordChanged", "accountSignedOutEverywhere", "eventCancellationDeclined"].includes(type)
    assert.equal(source.includes(`"${type}"`), !direct, type)
    if (type.startsWith("admin")) assert.equal(info.tone, "action", type)
  }
  const checked = [
    ...eventNotices({}), ...eventNotices({ status: "rejected", reviewedAt: T0 }),
    ...eventNotices({ status: "published", publishedAt: T0, reviewedBy: "admin1" }),
    ...refundNotices({}), ...refundNotices({ status: "failed", failedAt: T0 }),
  ]
  for (const item of checked) {
    assert.equal(Boolean(item.action), PLATFORM_NOTIFICATION_TYPES[item.type].tone === "action", item.type)
  }
})

test("every notification has its text in every language", () => {
  const texts = Object.fromEntries(["en", "es-MX", "pt-BR"].map(locale =>
    [locale, JSON.parse(fs.readFileSync(path.join(root, `messages/ui/noticesPlatform.${locale}.json`), "utf8"))]))
  const values = {
    event: "Rock {1} 'n' Roll", startsAt: "S", deadlineAt: "D", expiresAt: "X", amount: "MXN 1", note: "N <b>",
    promoter: "P", number: "S-1", team: "T", member: "M",
  }
  const placeholders = text => [...new Set([...text.matchAll(/\{(\w+)[,}]/g)].map(match => match[1]))].sort()
  for (const [locale, messages] of Object.entries(texts)) {
    const own = messages.NoticesPlatform
    assert.deepEqual(Object.keys(own).sort(), Object.keys(PLATFORM_NOTIFICATION_TYPES).sort(), locale)
    const t = createTranslator({ locale, messages, namespace: "NoticesPlatform", onError: error => { throw error } })
    for (const [type, info] of Object.entries(PLATFORM_NOTIFICATION_TYPES)) {
      const english = texts.en.NoticesPlatform[type]
      assert.deepEqual(Object.keys(own[type]), Object.keys(english), `${locale} ${type}`)
      assert.equal(Boolean(own[type].cta), info.tone === "action", `${type} button text`)
      for (const part of Object.keys(own[type])) {
        assert.deepEqual(placeholders(own[type][part]), placeholders(english[part]), `${locale} ${type}.${part}`)
        for (const has of ["yes", "no"]) {
          for (const quantity of [1, 3]) {
            const text = t(`${type}.${part}`, { ...values, quantity, hasNote: has, hasDeadlineAt: has })
            assert.ok(text && !/select|plural|undefined|#|  /.test(text), text)
          }
        }
      }
    }
  }
})

test("every record kind has a call that keeps it up to date", () => {
  const read = file => fs.readFileSync(path.join(root, file), "utf8")
  const kinds = [...read("lib/notifications/subjects/platform.ts").matchAll(/^ {2}(\w+): \{$/gm)].map(match => match[1])
  assert.equal(kinds.length, 17)
  const calls = ["app/api", "lib"].flatMap(folder => fs.readdirSync(path.join(root, folder), { recursive: true })
    .filter(file => file.endsWith(".ts")).map(file => read(path.join(folder, file)))).join("\n")
  for (const kind of kinds) assert.ok(calls.includes(`syncNotifications("${kind}"`), kind)
})
