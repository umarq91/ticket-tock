// Run with node --test scripts/test-night-board.mjs. No database or payments.
import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { posix } from "node:path"
import { test } from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import ts from "typescript"

const require = createRequire(import.meta.url)
const intl = require("next-intl")

function load(file, replacements = {}) {
  const { outputText } = ts.transpileModule(readFileSync(new URL("../" + file, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  })
  const exports = {}
  new Function("exports", "require", outputText)(exports, name => {
    if (replacements[name]) return replacements[name]
    // The app's own modules: "@/components/motion", "./Skeleton".
    if (name.startsWith("@/")) return own(name.slice(2))
    return name.startsWith(".") ? own(posix.join(posix.dirname(file), name)) : require(name)
  })
  return exports
}

const loaded = new Map()
function own(path) {
  if (path.endsWith(".css")) return {}
  const file = ["", ".ts", ".tsx", "/index.ts"].map(end => path + end)
    .find(name => /\.tsx?$/.test(name) && existsSync(new URL("../" + name, import.meta.url)))
  if (!file) throw new Error("No module " + path)
  if (!loaded.has(file)) loaded.set(file, load(file))
  return loaded.get(file)
}

// Merged like the app does: the main file plus messages/ui/*.<locale>.json.
function messagesFor(locale) {
  const ui = readdirSync(new URL("../messages/ui", import.meta.url)).filter(name => name.endsWith("." + locale + ".json"))
  return Object.assign({}, require("../messages/" + locale + ".json"), ...ui.map(name => require("../messages/ui/" + name)))
}

const { marketDate, parseMarketDate } = load("lib/commerce/marketDate.ts")
const { tockTradeHref } = load("components/resale/TockTradeFilters.tsx", {
  "@/lib/features": { PRIMARY_TICKETING_ENABLED: false }, "next-intl/server": {},
})

test("same instant appears on different local concert dates", () => {
  const date = new Date("2027-01-01T07:30:00Z")
  assert.equal(marketDate(date, "America/Tijuana"), "2026-12-31")
  assert.equal(marketDate(date, "America/Mexico_City"), "2027-01-01")
})

test("calendar accepts ISO days and rejects invalid dates", () => {
  assert.equal(parseMarketDate("2028-02-29"), "2028-02-29")
  for (const value of ["2027-02-29", "2027-02-30", "27-02-10", "2027-01-01T00:00Z", ""]) {
    assert.equal(parseMarketDate(value), null)
  }
})

test("date links keep the city and search text, reset returns to the schedule", () => {
  const url = new URL(tockTradeHref({ city: "Ciudad de México", day: "2027-01-01", q: "A & B" }), "https://example.test")
  assert.deepEqual(Object.fromEntries(url.searchParams), { city: "Ciudad de México", day: "2027-01-01", q: "A & B" })
  assert.equal(tockTradeHref({}), "/resale#tickets")
})

const { TicketBoard } = load("components/resale/TicketBoard.tsx", {
  "./OtherAppBuyButton": { OtherAppBuyButton: () => { throw new Error("Checkout mounted before ticket selection") } },
  "./EventPrint": load("components/resale/EventPrint.tsx"),
  "./TicketBoard.module.css": {},
})

for (const locale of ["es-MX", "pt-BR", "en"]) {
  test(locale + " renders the venue time, currency and own listing without opening checkout", () => {
    const messages = messagesFor(locale)
    const tickets = [{
      href: "/resale/events/demo?offer=a1", id: "a1", own: true, title: "Luz Polar", venue: "Foro", city: "CDMX",
      startsAt: "2027-01-02T02:30:00Z", zone: "America/Mexico_City", section: "General A",
      price: "$400.09", fee: "$44.01", total: "$444.10", currency: "MXN", dropping: false,
    }]
    const html = renderToStaticMarkup(createElement(intl.NextIntlClientProvider,
      { locale, messages, timeZone: "UTC", onError: error => { throw error } },
      createElement(TicketBoard, { tickets, signedIn: true })))
    for (const label of ["20:30", "Luz Polar", "General A", "$444.10", "MXN", messages.OtherAppResale.market.yourListing]) {
      assert.ok(html.includes(label), label)
    }
    assert.match(html, /tt-event-print/)
    assert.ok(html.includes('href="/resale/events/demo?offer=a1"'))
    assert.doesNotMatch(html, /<dialog[^>]+\sopen/)
  })
}

test("artwork stays consistent across equivalent show names and time zones", () => {
  const { EventPrint } = load("components/resale/EventPrint.tsx")
  const art = (title, startsAt) => renderToStaticMarkup(createElement(EventPrint, { title, startsAt, className: "print" }))
  const show = art("Luz Polar", "2027-01-02T02:30:00Z")
  assert.equal(show, art("  LUZ POLAR ", "2027-01-01T20:30:00-06:00"))
  assert.match(show, /aria-hidden="true"/)
  assert.equal(new Set(Array.from({ length: 32 }, (_, i) => art("Show " + i, "2027-01-02T02:30:00Z"))).size, 4)
})

const { boardPage, parseBoardFilters } = load("lib/commerce/boardFilters.ts", {
  "./resaleCategories": load("lib/commerce/resaleCategories.ts"),
})

test("category and all-in budget are applied before page limits", () => {
  const inventory = Array.from({ length: 130 }, (_, i) => ({
    currency: "MXN", buyerTotal: 50000 + i - 120, category: i < 100 ? "sports" : "concerts",
  }))
  const filters = { category: "concerts", budget: 500, sort: "high" }
  const first = boardPage(inventory, filters)
  assert.equal(first.total, 21)
  assert.equal(first.pages, 2)
  assert.equal(first.entries.length, 12)
  assert.equal(first.entries[0].buyerTotal, 50000)
  assert.equal(boardPage(inventory, { ...filters, page: 99 }).entries.length, 9)
  assert.equal(boardPage(inventory, { category: "theater" }).total, 0)
})

test("invalid discovery controls reset and legacy listings are under Other", () => {
  const filters = parseBoardFilters(key => ({ page: "-2", budget: "NaN", category: "bogus", sort: "random" })[key])
  assert.ok(Object.values(filters).every(value => value === undefined))
  assert.equal(boardPage([{ buyerTotal: 400, currency: "MXN" }], { category: "other" }).total, 1)
  const href = tockTradeHref({ category: "concerts", budget: 500, page: 2, sort: "low" })
  assert.equal(href, "/resale?category=concerts&budget=500&sort=low&page=2#tickets")
})

const eventRoutes = load("lib/commerce/resaleEvent.ts")
const show = { eventName: "Luz Polar", venueName: "Foro", city: "CDMX", startsAt: "2027-02-14T01:00:00Z" }
const path = eventRoutes.resaleEventPath(show)

test("public show URLs group matching offers and distinguish performances", () => {
  assert.equal(eventRoutes.resaleEventPath({ ...show, eventName: " luz   POLAR " }), path)
  assert.notEqual(eventRoutes.resaleEventPath({ ...show, venueName: "Arena" }), path)
  assert.notEqual(eventRoutes.resaleEventPath({ ...show, startsAt: "2027-02-15T01:00:00Z" }), path)
  assert.equal(eventRoutes.resaleEventTime(path.split("/").pop()).getTime(), Date.parse(show.startsAt))
  assert.equal(eventRoutes.resaleEventTime("bad-url"), null)
})

test("guest, buyer, seller, admin and expired offers render the correct event actions", async () => {
  const messages = messagesFor("en")
  const offer = { ...show, id: "offer1", ticketLabel: "General A", sellerId: "private-seller",
    timeZone: "America/Mexico_City", currency: "MXN", ticketPrice: 10000, serviceFee: 1100, buyerTotal: 11100 }
  let user
  const page = load("app/resale/events/[slug]/page.tsx", {
    "@/auth": { auth: async () => ({ user }) },
    "@/lib/commerce/tockTradeFeed": { publicEventOffers: async () => [offer] },
    "@/lib/commerce/resaleEvent": eventRoutes,
    "@/lib/pricing/currencyUnits": load("lib/pricing/currencyUnits.ts"),
    "@/components/resale/EventPrint": load("components/resale/EventPrint.tsx"),
    "@/components/resale/OtherAppBuyButton": { OtherAppBuyButton: ({ signedIn, returnTo }) => signedIn ? "CHECKOUT" : returnTo },
    "./ShareEvent": { ShareEvent: () => null },
    "next-intl/server": {
      getTranslations: namespace => require("use-intl").createTranslator({ locale: "en", messages, namespace }),
      getFormatter: () => require("use-intl").createFormatter({ locale: "en" }),
    },
  })
  const render = async (offer = "offer1") => renderToStaticMarkup(createElement(intl.NextIntlClientProvider,
    { locale: "en", messages, timeZone: "UTC" }, await page.default({
      params: Promise.resolve({ slug: path.split("/").pop() }), searchParams: Promise.resolve({ offer }),
    })))
  const guest = await render()
  assert.ok(guest.includes(path + "?offer=offer1#receipt"))
  assert.ok(guest.includes("111.00") && !guest.includes("private-seller"))
  user = { id: "buyer" }
  assert.ok((await render()).includes("CHECKOUT"))
  assert.ok(!(await render("missing")).includes("CHECKOUT"))
  user = { id: "private-seller" }
  assert.ok((await render()).includes("/resale/sell#my-listings"))
  user = { id: "staff", role: "admin" }
  assert.ok((await render()).includes("/dashboard/admin/tocktrade"))
})
