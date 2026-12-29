import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import { test } from "node:test"
import ts from "typescript"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
function load(file, modules = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  })
  const mod = { exports: {} }
  new Function("require", "module", "exports", outputText)(name => {
    if (name in modules) {
      const value = modules[name]
      return value && "default" in value ? { __esModule: true, ...value } : value
    }
    if (!name.startsWith("@/") && name !== "server-only") return require(name)
    throw new Error(`Unexpected dependency ${name}`)
  }, mod, mod.exports)
  return mod.exports
}
const cors = { mobileCorsHeaders: {}, mobileOptionsResponse: () => new Response(null, { status: 204 }) }
const responses = load("lib/mobile/apiResponse.ts", { "@/lib/mobile-auth/cors": cors })
const common = { "@/lib/mobile/apiResponse": responses, "@/lib/mobile-auth/cors": cors, "@/lib/dbConnect": { dbConnect: async () => {} } }
const id = "507f1f77bcf86cd799439011"
const request = (body, method = "POST", url = "https://test.invalid/") => new Request(url, { method, ...(body && { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }) })
const context = { params: Promise.resolve({ orderId: id, listingId: id }) }

test("native seller onboarding uses app callbacks and rejects bad country or anonymous calls", async () => {
  let user = { id: "seller" }, called = []
  const route = load("app/api/mobile/resale/connect/onboarding/route.ts", {
    ...common, "@/lib/features": { EXTERNAL_RESALE_ENABLED: true },
    "@/lib/mobile-auth/require-mobile-user": { requireMobileUser: async () => user },
    "@/lib/commerce/resaleSellerConnect": { SellerConnectError: class extends Error {}, createSellerConnectLink: async (...args) => { called.push(args); return "https://stripe.invalid/setup" } },
  })
  const success = await route.POST(request({ countryCode: "MX" }))
  assert.equal(success.status, 200)
  assert.equal((await success.json()).data.url, "https://stripe.invalid/setup")
  assert.deepEqual(called, [["seller", "MX", "app"]])
  assert.equal((await route.POST(request({ countryCode: "US" }))).status, 422)
  user = null
  assert.equal((await route.POST(request({ countryCode: "MX" }))).status, 401)
  assert.equal(called.length, 1)
})

test("seller readiness exposes no account as false, then the refreshed state", async () => {
  let account = null, options
  const route = load("app/api/mobile/resale/connect/route.ts", {
    ...common, "@/lib/mobile-auth/require-mobile-user": { requireMobileUser: async () => ({ id: "seller" }) },
    "@/lib/commerce/resaleSellerConnect": { getSellerConnectState: async (_id, received) => { options = received; return account } },
  })
  assert.deepEqual((await (await route.GET(request(null, "GET"))).json()).data, { connected: false, ready: false, account: null })
  account = { countryCode: "MX", currency: "MXN", ready: true }
  assert.equal((await (await route.GET(request(null, "GET"))).json()).data.ready, true)
  assert.deepEqual(options, { refresh: true })
})

test("Stripe links preserve web returns and use app returns for app onboarding", async () => {
  const saved = process.env.NEXT_PUBLIC_APP_URL
  process.env.NEXT_PUBLIC_APP_URL = "https://test.invalid"
  const bodies = []
  const account = { stripeConnectedAccountId: "acct_test", payoutRoute: "connect", countryCode: "MX", defaultCurrency: "MXN", detailsSubmitted: true, transfersEnabled: true }
  const service = load("lib/commerce/resaleSellerConnect.ts", {
    "server-only": {}, ...common,
    "@/lib/commerce/syncPromoterAccount": { syncPromoterAccount: async () => {} },
    "@/lib/commerce/resaleMarkets": { resaleCurrency: country => country === "MX" ? "MXN" : null },
    "@/lib/stripe": { stripe: { v2: { core: { accountLinks: { create: async body => { bodies.push(body); return { url: "https://stripe.invalid/" } } } } } } },
    "@/models/PromoterAccount": { default: { findOne: async () => account } },
    "@/models/User": { default: { findById: () => ({ select: () => ({ lean: async () => ({ accountStatus: "active", emailVerified: new Date() }) }) }) } },
  })
  try {
    await service.createSellerConnectLink("seller", "MX")
    await service.createSellerConnectLink("seller", "MX", "app")
    assert.equal(bodies[0].use_case.account_onboarding.return_url, "https://test.invalid/api/resale/connect/return")
    assert.equal(bodies[1].use_case.account_onboarding.return_url, "https://test.invalid/mobile/connect/return")
    assert.equal(bodies[1].use_case.account_onboarding.refresh_url, "https://test.invalid/mobile/connect/refresh")
  } finally {
    if (saved === undefined) delete process.env.NEXT_PUBLIC_APP_URL
    else process.env.NEXT_PUBLIC_APP_URL = saved
  }
})

test("pending payments are visible only to their buyer and only become paid after fulfillment", async () => {
  let viewer = { id: "buyer" }
  const row = { _id: id, status: "pending_payment", paidAt: null, reservedUntil: new Date(Date.now() + 60000), currency: "MXN", buyerTotal: 11100 }
  const route = load("app/api/mobile/resale/external-orders/[orderId]/payment-status/route.ts", {
    ...common, "@/lib/mobile-auth/require-mobile-user": { requireMobileUser: async () => viewer },
    "@/models/ExternalResaleOrder": { default: { findOne: filter => ({ select: () => ({ lean: async () => filter.buyerId === "buyer" && filter._id === id ? row : null }) }) } },
  })
  assert.equal((await (await route.GET(request(null, "GET"), context)).json()).data.paid, false)
  viewer = { id: "other" }
  assert.equal((await route.GET(request(null, "GET"), context)).status, 404)
  viewer = { id: "buyer" }
  row.paidAt = new Date()
  row.status = "awaiting_transfer"
  assert.equal((await (await route.GET(request(null, "GET"), context)).json()).data.paid, true)
  viewer = null
  assert.equal((await route.GET(request(null, "GET"), context)).status, 401)
})

test("checkout return carries order id for success and cancel, rejecting injected parameters", async () => {
  const route = load("app/mobile/resale/checkout/return/route.ts", { "@/lib/mobile/appScheme": { mobileAppLink: value => `tickettock-test://${value}` } })
  for (const result of ["success", "cancelled"]) {
    const response = route.GET(request(null, "GET", `https://test.invalid/?orderId=${id}&result=${result}`))
    assert.equal(response.status, 200)
    assert.ok((await response.text()).includes(`tickettock-test://checkout/${result}?orderId=${id}`))
  }
  assert.equal(route.GET(request(null, "GET", "https://test.invalid/?orderId=bad&result=success")).status, 400)
  assert.equal(route.GET(request(null, "GET", `https://test.invalid/?orderId=${id}&result=evil`)).status, 400)
})

test("app admin authorization refuses customers and revoked tokens", async () => {
  let user = null
  const helper = load("lib/commerce/externalResaleReviewAdmin.ts", {
    "server-only": {}, ...common, "@/auth": { auth: async () => null },
    "@/lib/mobile-auth/requireAppOrWebUser": { requireAppOrWebUser: async () => user },
    "@/models/User": { default: { findById: () => ({ select: () => ({ lean: async () => ({ _id: id }) }) }) } },
  })
  assert.equal(await helper.getExternalResaleReviewAdmin(request(null, "GET")), null)
  user = { id, role: "customer" }
  assert.equal(await helper.getExternalResaleReviewAdmin(request(null, "GET")), null)
  user = { id, role: "admin" }
  assert.equal(await helper.getExternalResaleReviewAdmin(request(null, "GET")), id)
})

test("single listing hides private pending listings from other users", async () => {
  let viewer = null
  const row = { _id: id, sellerId: "owner", status: "pending_review", listingPrice: 10000, currency: "MXN" }
  const route = load("app/api/mobile/resale/external-listings/[listingId]/route.ts", {
    ...common, "@/lib/features": { EXTERNAL_RESALE_ENABLED: true },
    "@/lib/mobile-auth/requireAppOrWebUser": { requireAppOrWebUser: async () => viewer },
    "@/lib/notifications/sync": { syncNotifications: async () => {} },
    "@/lib/commerce/externalListingSerialize": { serializeListing: value => ({ id: value._id, status: value.status }) },
    "@/lib/commerce/externalResaleVerification": { approvedExternalListingFilter: () => ({ "verification.status": "approved" }) },
    "@/lib/commerce/otherAppCutoffs": { otherAppOnSaleFilter: () => ({}) },
    "@/lib/pricing/resalePriceDrops": { getResalePricingSummaries: async () => new Map(), stopResalePriceDrop: async () => false },
    "@/models/ExternalResaleListing": { default: { findOne: filter => ({ lean: async () => filter.$or.some(branch => branch.sellerId === row.sellerId) ? row : null }) } },
  })
  assert.equal((await route.GET(request(null, "GET"), context)).status, 404)
  viewer = { id: "other" }
  assert.equal((await route.GET(request(null, "GET"), context)).status, 404)
  viewer = { id: "owner" }
  assert.equal((await route.GET(request(null, "GET"), context)).status, 200)
})

test("grouped event offers expose prices and ownership without seller identities", async () => {
  const route = load("app/api/mobile/resale/events/[slug]/route.ts", {
    ...common, "@/lib/mobile-auth/requireAppOrWebUser": { requireAppOrWebUser: async () => ({ id: "seller" }) },
    "@/lib/commerce/tockTradeFeed": {
      publicEventOffers: async slug => slug === "valid" ? [{ id, sellerId: "seller", ticketPrice: 10000, serviceFee: 1100 }] : [],
      toTockTradeFeedItem: offer => ({ id: offer.id, buyerTotal: 11100 }),
    },
  })
  const response = await route.GET(request(null, "GET"), { params: Promise.resolve({ slug: "valid" }) })
  const [offer] = (await response.json()).data.offers
  assert.equal(offer.isOwnListing, true)
  assert.equal(offer.buyerTotal, offer.ticketPrice + offer.serviceFee)
  assert.equal("sellerId" in offer, false)
  assert.equal((await route.GET(request(null, "GET"), { params: Promise.resolve({ slug: "missing" }) })).status, 404)
})

test("mobile market applies website board filters and pagination after discovery", async () => {
  const categories = load("lib/commerce/resaleCategories.ts")
  const board = load("lib/commerce/boardFilters.ts", { "./resaleCategories": categories })
  const locale = load("lib/validation/locale.ts", { "@/i18n/config": load("i18n/config.ts") })
  let received
  const inventory = Array.from({ length: 15 }, (_, index) => ({
    id: String(index), kind: "other_app", sellerId: "seller", category: "concerts", currency: "MXN",
    buyerTotal: 10000 + index, ticketPrice: 9000, serviceFee: 1000 + index,
  }))
  const route = load("app/api/mobile/resale/market/route.ts", {
    ...common, "@/lib/validation/locale": locale, "@/lib/features": { EXTERNAL_RESALE_ENABLED: true },
    "@/lib/commerce/boardFilters": board,
    "@/lib/commerce/marketDate": { parseMarketDate: value => value === "2027-02-06" ? value : null },
    "@/lib/commerce/resaleEvent": { resaleEventPath: () => "/resale/events/example" },
    "@/lib/mobile-auth/requireAppOrWebUser": { requireAppOrWebUser: async () => ({ id: "seller" }) },
    "@/lib/commerce/tockTradeFeed": {
      TOCKTRADE_FILTERS: ["all", "week", "under500"],
      getMarketInventory: async query => { received = query; return inventory },
      toTockTradeFeedItem: entry => ({ id: entry.id, buyerTotal: entry.buyerTotal }),
    },
  })
  const response = await route.GET(request(null, "GET", "https://test.invalid/?city=Guadalajara&day=2027-02-06&page=2&budget=500&category=concerts"))
  const data = (await response.json()).data
  assert.equal(received.city, "Guadalajara")
  assert.equal(received.day, "2027-02-06")
  assert.equal(data.total, 15)
  assert.equal(data.pages, 2)
  assert.equal(data.items.length, 3)
  assert.equal(data.items[0].isOwnListing, true)
  assert.equal("sellerId" in data.items[0], false)
  assert.equal((await route.GET(request(null, "GET", "https://test.invalid/?day=wrong"))).status, 422)
})

test("admin resale queues deny non-admin reads before touching the database", async () => {
  for (const [file, model, constants] of [
    ["listings", "ExternalResaleListing", { EXTERNAL_LISTING_STATUSES: ["pending_review", "active"] }],
    ["orders", "ExternalResaleOrder", { EXTERNAL_ORDER_STATUSES: ["awaiting_transfer", "claim_open"] }],
  ]) {
    let allowed = false
    const route = load(`app/api/mobile/admin/resale/${file}/route.ts`, {
      ...common, "@/lib/commerce/externalResaleReviewAdmin": { getExternalResaleReviewAdmin: async () => allowed ? id : null },
      [`@/models/${model}`]: { ...constants, default: { find: () => { throw Error("Must not access model") } } },
    })
    assert.equal((await route.GET(request(null, "GET"))).status, 403)
    allowed = true
    assert.equal((await route.GET(request(null, "GET", "https://test.invalid/?limit=101"))).status, 422)
    assert.equal((await route.GET(request(null, "GET", "https://test.invalid/?status=unknown"))).status, 422)
  }
})

test("customer order serialization keeps payout failures visible only to the seller", async () => {
  const { serializeExternalOrder } = load("lib/commerce/externalResaleSerialize.ts", {
    "@/lib/commerce/externalClaimWindows": { buyerClaimReasons: () => [], canConfirmReceived: () => false },
    "@/lib/commerce/resaleMarkets": { listingTimeZone: () => "America/Mexico_City" },
    "@/models/ExternalResaleOrder": { EXTERNAL_CLAIM_REASONS: [] },
  })
  const order = {
    _id: id, buyerId: "buyer", sellerId: "seller", status: "payout_processing", currency: "MXN",
    deliveryMethod: "platform_transfer", buyerTotal: 11100, sellerProceeds: 9500,
    payoutEligibleAt: new Date(), payoutError: "seller_payout_account_not_ready", payoutRetryAt: new Date(),
  }
  const buyer = await serializeExternalOrder({ order, listing: null, viewerId: "buyer", includeQr: false })
  const seller = await serializeExternalOrder({ order, listing: null, viewerId: "seller", includeQr: false })
  assert.equal(buyer.status, "payout_due")
  assert.equal(buyer.payoutError, null)
  assert.equal(buyer.payoutRetryAt, null)
  assert.equal(seller.payoutError, "seller_payout_account_not_ready")
  assert.equal(seller.amount, 9500)
  assert.equal(buyer.amount, 11100)
})
