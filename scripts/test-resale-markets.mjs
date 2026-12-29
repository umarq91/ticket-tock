// Launch countries, currencies, time zones and the Stripe payout rules for
// resale sellers. No DB, credentials or network needed.
// Run: npm run test:resale-markets
import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const ts = require("typescript")
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const cache = new Map()

// Runs a project module; `fakes` replace imports by name.
function load(file, fakes = {}, modules = cache) {
  if (modules.has(file)) return modules.get(file)
  const compiled = { exports: {} }
  modules.set(file, compiled.exports)
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  })
  new Function("module", "exports", "require", outputText)(compiled, compiled.exports, (name) => {
    if (name in fakes) return fakes[name]
    if (name === "server-only") return {}
    if (name.startsWith("@/")) return load(`${name.slice(2)}.ts`, fakes, modules)
    return name.startsWith("./") ? load(path.join(path.dirname(file), `${name}.ts`), fakes, modules) : require(name)
  })
  modules.set(file, compiled.exports)
  return compiled.exports
}

const markets = load("lib/commerce/resaleMarkets.ts")
const rules = load("lib/commerce/externalOrderRules.ts")

test("Mexico is the only open country, in pesos, with valid time zones", () => {
  assert.deepEqual(markets.RESALE_COUNTRIES, ["MX"])
  assert.equal(markets.resaleCurrency("mx"), "MXN")
  assert.equal(markets.resaleTimeZones("MX")[0], "America/Mexico_City")
  for (const timeZone of markets.resaleTimeZones("MX")) new Intl.DateTimeFormat("en", { timeZone })
})

test("other countries are closed", () => {
  for (const code of ["CL", "US", "GB", "ES", "XX"]) assert.equal(markets.resaleCurrency(code), null)
})

test("older listings without a time zone keep the one they were made in", () => {
  assert.equal(markets.listingTimeZone({}), "America/Santiago")
  assert.equal(markets.listingTimeZone(null), "America/Santiago")
  assert.equal(markets.listingTimeZone({ timeZone: "America/Tijuana" }), "America/Tijuana")
})

test("the minimum price is 20 pesos, in centavos", () => {
  assert.equal(markets.minimumResalePrice("MXN"), 2000)
})

test("payouts only go out in an open market's currency, never an old one", () => {
  assert.deepEqual(rules.payoutStartFilter(new Date()).currency, { $in: ["MXN"] })
  assert.equal(rules.markPaidFilter, undefined)
})

test("the old Spanish code still opens the Mexican Spanish site", () => {
  const { currentLocale, supportedLocales } = load("i18n/config.ts")
  const { localeSchema } = load("lib/validation/locale.ts")
  assert.deepEqual([...supportedLocales], ["es-MX", "en", "pt-BR"])
  assert.equal(currentLocale("es-CL"), "es-MX")
  assert.equal(currentLocale("pt-BR"), "pt-BR")
  assert.equal(localeSchema.parse("es-CL"), "es-MX")
  assert.equal(localeSchema.default("es-MX").parse(undefined), "es-MX")
  assert.equal(localeSchema.safeParse("fr").success, false)
})

test("a payout needs an accepted delivery and no refund or dispute", () => {
  const filter = rules.payoutStartFilter(new Date())
  assert.equal(filter.status, "payout_due")
  assert.equal(filter.paidOutAt, null)
  assert.equal(filter.refundStartedAt, null)
  assert.deepEqual(filter.stripeDisputeBlocked, { $ne: true })
  assert.deepEqual(filter.sellerEvidenceAt, { $ne: null })
})

test("a refund cannot start while a payout is being sent", () => {
  assert.ok(JSON.stringify(rules.refundLockFilter("order", {})).includes("payout_processing"))
})

// The payout job with an in-memory order and a fake Stripe.
function payoutRun({ order = {}, account = {}, existing = [], create } = {}) {
  const Stripe = require("stripe")
  const calls = []
  const state = {
    _id: { toString: () => "o1" }, sellerId: "s1", currency: "GBP", sellerProceeds: 9500,
    status: "payout_due", payoutAttempts: 0, ...order,
  }
  const fakes = {
    stripe: { __esModule: true, default: Stripe },
    "@/lib/stripe": { stripe: { transfers: {
      list: async () => ({ data: existing }),
      create: async (body, options) => {
        calls.push({ body, options })
        return create ? create(Stripe, calls.length) : { id: "tr_1" }
      },
    } } },
    "@/lib/notifications/sync": { syncNotifications: async () => {} },
    "@/lib/commerce/resaleSellerConnect": {
      isConnectAccountReady: (value) => Boolean(value?.transfersEnabled),
    },
    "@/models/PromoterAccount": { __esModule: true, default: { findOne: () => ({ lean: async () => ({
      stripeConnectedAccountId: "acct_1", transfersEnabled: true, defaultCurrency: "GBP", ...account,
    }) }) } },
    "@/models/ExternalResaleOrder": { __esModule: true, default: {
      find: () => ({ select: () => ({ sort: () => ({ limit: () => ({ lean: async () => [{ ...state }] }) }) }) }),
      findOneAndUpdate: (filter, update) => ({ lean: async () => {
        if (filter.status !== state.status) return null
        Object.assign(state, update.$set)
        return { ...state }
      } }),
      updateOne: async (filter, update) => {
        if (filter.status !== state.status) return
        Object.assign(state, update.$set)
        if (update.$inc) state.payoutAttempts += update.$inc.payoutAttempts
      },
    } },
  }
  const { payExternalResaleSellers } = load("lib/commerce/payExternalResaleSellers.ts", fakes, new Map())
  return { calls, state, run: payExternalResaleSellers }
}

async function withPayoutsOn(work) {
  const before = process.env.RESALE_AUTO_PAYOUTS_ENABLED
  process.env.RESALE_AUTO_PAYOUTS_ENABLED = "true"
  const log = console.error
  console.error = () => {}
  try {
    await work()
  } finally {
    console.error = log
    if (before === undefined) delete process.env.RESALE_AUTO_PAYOUTS_ENABLED
    else process.env.RESALE_AUTO_PAYOUTS_ENABLED = before
  }
}

test("payouts are off unless switched on", async () => {
  delete process.env.RESALE_AUTO_PAYOUTS_ENABLED
  const job = payoutRun()
  await job.run()
  assert.equal(job.calls.length, 0)
  assert.equal(job.state.status, "payout_due")
})

test("a due order is paid once, in full, to the seller's account", () => withPayoutsOn(async () => {
  const job = payoutRun()
  await job.run()
  await job.run()
  assert.equal(job.calls.length, 1)
  assert.equal(job.calls[0].body.amount, 9500)
  assert.equal(job.calls[0].body.currency, "gbp")
  assert.equal(job.calls[0].body.destination, "acct_1")
  assert.equal(job.state.status, "paid_out")
  assert.equal(job.state.stripeTransferId, "tr_1")
}))

test("a transfer Stripe already made is recorded, not repeated", () => withPayoutsOn(async () => {
  const job = payoutRun({ order: { status: "payout_processing" }, existing: [{ id: "tr_old" }] })
  await job.run()
  assert.equal(job.calls.length, 0)
  assert.equal(job.state.stripeTransferId, "tr_old")
}))

test("a lost answer keeps the order locked; the retry uses the same key", () => withPayoutsOn(async () => {
  const job = payoutRun({ create: (Stripe, call) => {
    if (call === 1) throw new Stripe.errors.StripeConnectionError({ message: "lost" })
    return { id: "tr_2" }
  } })
  await job.run()
  assert.equal(job.state.status, "payout_processing")
  await job.run()
  assert.equal(job.state.status, "paid_out")
  assert.equal(job.calls[0].options.idempotencyKey, job.calls[1].options.idempotencyKey)
}))

test("a refusal puts the order back to due, with the reason and a later retry", () => withPayoutsOn(async () => {
  const job = payoutRun({ create: (Stripe) => {
    throw new Stripe.errors.StripeInvalidRequestError({ message: "no", code: "balance_insufficient" })
  } })
  await job.run()
  assert.equal(job.state.status, "payout_due")
  assert.equal(job.state.payoutError, "balance_insufficient")
  assert.equal(job.state.payoutAttempts, 1)
  assert.ok(job.state.payoutRetryAt > new Date())
}))

test("no transfer to an unfinished account, another currency, or a disputed order", () => withPayoutsOn(async () => {
  for (const options of [
    { account: { transfersEnabled: false } },
    { account: { defaultCurrency: "EUR" } },
    { order: { stripeDisputeBlocked: true } },
  ]) {
    const job = payoutRun(options)
    await job.run()
    assert.equal(job.calls.length, 0)
    assert.notEqual(job.state.status, "paid_out")
  }
}))

test("seller and buyer notices use the correct recipients, stable keys and delivery gate", async () => {
  const original = process.env.APP_URL
  process.env.APP_URL = "https://test.invalid"
  const now = new Date("2027-01-01T00:00:00Z")
  const state = {
    _id: "order-demo", listingId: "listing-demo", buyerId: "buyer", sellerId: "seller",
    transferRecipientEmail: "recipient@example.test", transferDeadlineAt: new Date(+now + 12 * 3600000),
    payoutEligibleAt: new Date(+now + 3600000), buyerApprovedNoticeEmailId: null,
  }
  const emails = []
  let delivery = "sent"
  const fakes = {
    "@/lib/dbConnect": { dbConnect: async () => {} },
    "@/lib/email": {
      sendExternalOrderNoticeEmail: async value => { emails.push(value); return "email-id" },
      getExternalOrderNoticeDelivery: async () => delivery,
    },
    "@/lib/notifications/sendPushNotification": { sendPushNotification: async () => {} },
    "@/models/User": { __esModule: true, default: { findById: id => ({ select: () => ({
      lean: async () => ({ email: id + "@example.test", accountStatus: "active", emailVerified: now }),
    }) }) } },
    "@/models/ExternalResaleListing": { __esModule: true, default: { findById: () => ({ select: () => ({
      lean: async () => ({ event: { name: "Demo", timeZone: "America/Mexico_City" }, ticketLabel: "A1" }),
    }) }) } },
    "@/models/ExternalResaleOrder": { __esModule: true, default: {
      findOneAndUpdate: (filter, update) => ({ lean: async () => {
        // This mock focuses on worker effects; filter semantics are tested separately.
        const sent = Object.keys(filter).find(key => key.endsWith("NoticeAt"))
        if (state[sent]) return null
        Object.assign(state, update.$set)
        return { ...state }
      } }),
      updateOne: async (_filter, update) => {
        Object.assign(state, update.$set)
        if (update.$max && +state.payoutEligibleAt < +update.$max.payoutEligibleAt) state.payoutEligibleAt = update.$max.payoutEligibleAt
      },
      find: filter => ({ select: () => ({ limit: () => ({ lean: async () =>
        filter.buyerApprovedNoticeEmailId && state.buyerApprovedNoticeEmailId && !state.buyerApprovedNoticeDeliveredAt ? [{ ...state }] : []
      }) }) }),
    } },
  }
  try {
    const worker = load("lib/commerce/externalOrderNotices.ts", fakes, new Map())
    assert.equal(await worker.sendOrderNotice("sellerPaid", state._id, now), true)
    assert.equal(await worker.sendOrderNotice("sellerPaid", state._id, now), false)
    assert.equal(emails[0].email, "seller@example.test")
    assert.ok(emails[0].lines.some(line => line.includes(state.transferRecipientEmail)))
    assert.equal(emails[0].idempotencyKey, "external-order-order-demo-sellerPaid")
    await worker.sendOrderNotice("buyerApproved", state._id, now)
    assert.equal(emails[1].email, "buyer@example.test")
    assert.equal(state.buyerApprovedNoticeEmailId, "email-id")
    await worker.sendDueOrderNotices(now)
    assert.equal(state.buyerApprovedNoticeDeliveredAt, undefined)
    delivery = "delivered"
    await worker.sendDueOrderNotices(now)
    assert.equal(+state.buyerApprovedNoticeDeliveredAt, +now)
    assert.equal(+state.payoutEligibleAt, +now + 24 * 3600000)
  } finally {
    if (original === undefined) delete process.env.APP_URL
    else process.env.APP_URL = original
  }
})

// The payout set-up link with a fake Stripe and database.
async function sellerLink({ existing = null, asked = [], purpose = "resale_seller", updateFails = false } = {}) {
  const calls = { create: [], update: [] }
  const originalUrl = process.env.NEXT_PUBLIC_APP_URL
  const originalError = console.error
  process.env.NEXT_PUBLIC_APP_URL = "https://test.invalid"
  if (updateFails) console.error = () => {}
  try {
    const { createSellerConnectLink } = load("lib/commerce/resaleSellerConnect.ts", {
      "@/lib/dbConnect": { dbConnect: async () => {} },
      "@/lib/commerce/syncPromoterAccount": { syncPromoterAccount: async () => {} },
      "@/lib/stripe": { stripe: { v2: { core: {
        accounts: {
          create: async params => { calls.create.push(params); return { id: "acct_new" } },
          retrieve: async () => ({ metadata: { purpose }, requirements: { entries: asked.map(description => ({ description })) } }),
          update: async (id, params) => {
            calls.update.push({ id, params })
            if (updateFails) throw new Error("refused")
          },
        },
        accountLinks: { create: async ({ account }) => ({ url: `https://stripe.test/${account}` }) },
      } } } },
      "@/models/User": { __esModule: true, default: { findById: () => ({ select: () => ({
        lean: async () => ({ _id: "u1", name: "Ana", email: "ana@example.test", accountStatus: "active", emailVerified: new Date() }),
      }) }) } },
      "@/models/PromoterAccount": { __esModule: true, default: {
        findOne: async () => existing, create: async value => value,
      } },
    }, new Map())
    return { ...calls, url: await createSellerConnectLink("u1", "MX") }
  } finally {
    console.error = originalError
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL
    else process.env.NEXT_PUBLIC_APP_URL = originalUrl
  }
}
const unfinished = { stripeConnectedAccountId: "acct_old", countryCode: "MX", defaultCurrency: "MXN" }
const CATEGORY = "configuration.merchant.mcc"
const WEBSITE = "defaults.profile.business_url"

test("a new seller account has a category and description, so Stripe asks for no website", async () => {
  const { create, update, url } = await sellerLink()
  assert.equal(create[0].configuration.merchant.mcc, "7922")
  assert.ok(create[0].defaults.profile.product_description)
  assert.equal(create[0].defaults.profile.business_url, undefined)
  assert.equal(update.length, 0)
  assert.equal(url, "https://stripe.test/acct_new")
})

test("an unfinished seller account gets only the details Stripe still asks for", async () => {
  const both = await sellerLink({ existing: unfinished, asked: [CATEGORY, WEBSITE] })
  assert.equal(both.create.length, 0)
  assert.equal(both.update[0].id, "acct_old")
  assert.equal(both.update[0].params.configuration.merchant.mcc, "7922")
  assert.deepEqual(both.update[0].params.include, ["requirements"])
  assert.ok(both.update[0].params.defaults.profile.product_description)
  const website = await sellerLink({ existing: unfinished, asked: [WEBSITE] })
  assert.equal(website.update[0].params.configuration, undefined)
  assert.equal((await sellerLink({ existing: unfinished, asked: ["external_account"] })).update.length, 0)
})

test("promoter and finished accounts are left alone, and a failed update still opens Stripe", async () => {
  const asked = [CATEGORY, WEBSITE]
  assert.equal((await sellerLink({ existing: unfinished, asked, purpose: null })).update.length, 0)
  assert.equal((await sellerLink({ existing: unfinished, asked, purpose: "tockmission" })).update.length, 0)
  const finished = { ...unfinished, detailsSubmitted: true, transfersEnabled: true }
  assert.equal((await sellerLink({ existing: finished, asked })).update.length, 0)
  assert.equal((await sellerLink({ existing: unfinished, asked, updateFails: true })).url, "https://stripe.test/acct_old")
})
