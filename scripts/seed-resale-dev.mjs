// scripts/seed-resale-dev.mjs
//
// Fake sellers, buyers and Ticketmaster listings for trying the resale flow
// by hand: npm run seed:resale (with npm run dev running and resale on).
// Everything goes through the app's own routes, so it also checks them.
// Only a DEVELOPMENT database, a Stripe test key and a local app.
// Safe to run again. All accounts use SEED_USER_PASSWORD from .env.local.
//
// Sellers get a made-up, "finished" Stripe payout account
// (acct_fake_...), so they can list without Stripe Connect. No money can be
// sent to it.

import Module, { createRequire } from "node:module"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")

const originalResolve = Module._resolveFilename
Module._resolveFilename = function resolve(request, ...rest) {
  return originalResolve.call(
    this,
    request.startsWith("@/") ? path.join(root, request.slice(2)) : request,
    ...rest,
  )
}
Module._extensions[".ts"] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, filename)
}

process.loadEnvFile(path.join(root, ".env.local"))
const { MONGODB_URI, MONGODB_DB_NAME, SEED_USER_PASSWORD, STRIPE_SECRET_KEY } = process.env
const appUrl = new URL(process.env.SEED_APP_URL ?? "http://localhost:3001")

if (!MONGODB_URI || !MONGODB_DB_NAME?.toLowerCase().includes("dev")) {
  throw new Error('Refusing to seed: MONGODB_DB_NAME must contain "dev".')
}
if (!STRIPE_SECRET_KEY?.startsWith("sk_test_")) throw new Error("STRIPE_SECRET_KEY must be a test key.")
if (appUrl.hostname !== "localhost" && !appUrl.hostname.endsWith(".localhost")) {
  throw new Error("SEED_APP_URL must be a localhost address.")
}
if (!SEED_USER_PASSWORD) throw new Error("Set SEED_USER_PASSWORD in .env.local first.")

const mongoose = require("mongoose")
const { hash } = require("bcryptjs")
const { fromZonedTime, formatInTimeZone } = require("date-fns-tz")
const sharp = require("sharp")
const User = require("@/models/User.ts").default
const PromoterAccount = require("@/models/PromoterAccount.ts").default
const { resaleCurrency } = require("@/lib/commerce/resaleMarkets.ts")
const { toMinorUnits } = require("@/lib/pricing/currencyUnits.ts")
const legal = require("@/lib/legal.ts")

const ACCOUNTS = [
  { name: "Test Admin", email: "admin@tickettock.test", role: "admin" },
  { name: "Sofía Seller", email: "seller.one@tickettock.test", payout: "MX" },
  { name: "Marco Seller", email: "seller.two@tickettock.test", payout: "MX" },
  // No payout set-up yet: to try that step by hand.
  { name: "Nico New", email: "seller.new@tickettock.test" },
  { name: "Bea Buyer", email: "buyer.one@tickettock.test" },
  { name: "Ben Buyer", email: "buyer.two@tickettock.test" },
]

const LISTINGS = [
  { seller: "seller.one", name: "Demo: Noche de Rock", venueName: "Palacio de los Deportes", city: "Ciudad de México", countryCode: "MX", timeZone: "America/Mexico_City", days: 8, paid: 1800, price: 1500, approve: true },
  { seller: "seller.one", name: "Demo: Festival del Norte", venueName: "Parque Fundidora", city: "Monterrey", countryCode: "MX", timeZone: "America/Monterrey", days: 12, paid: 2400, price: 1999.5, approve: true },
  { seller: "seller.two", name: "Demo: Mariachi Sinfónico", venueName: "Auditorio Telmex", city: "Guadalajara", countryCode: "MX", timeZone: "America/Mexico_City", days: 5, paid: 950, price: 700, approve: true },
  { seller: "seller.two", name: "Demo: Baja Beats", venueName: "Audiorama El Trompo", city: "Tijuana", countryCode: "MX", timeZone: "America/Tijuana", days: 10, paid: 1200, price: 1100, approve: true },
  // Left for an admin to approve or reject by hand.
  { seller: "seller.one", name: "Demo: Teatro en Vivo", venueName: "Teatro Metropólitan", city: "Ciudad de México", countryCode: "MX", timeZone: "America/Mexico_City", days: 9, paid: 1300, price: 990, approve: false },
  { seller: "seller.two", name: "Demo: Caribe Electrónico", venueName: "Oasis Arena", city: "Cancún", countryCode: "MX", timeZone: "America/Cancun", days: 7, paid: 1600, price: 1250, approve: false },
]

async function fakeScreenshot(title, lines) {
  const text = [title, ...lines, "FAKE TEST IMAGE - NOT A REAL TICKET"]
    .map((line, i) => `<text x="40" y="${90 + i * 60}" font-family="Helvetica" font-size="${i ? 28 : 38}" fill="#111">${line.replace(/&/g, "&amp;")}</text>`)
    .join("")
  const png = await sharp(Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="${140 + text.split("<text").length * 60}"><rect width="100%" height="100%" fill="#fff"/>${text}</svg>`,
  )).png().toBuffer()
  return `data:image/png;base64,${png.toString("base64")}`
}

// Its own address, so these sign-ins don't use up the per-address sign-in
// limit of the person testing on this computer.
const TEST_ADDRESS = `203.0.113.${Math.floor(Math.random() * 254) + 1}`

async function signIn(email) {
  const cookies = new Map()
  const request = async (pathname, options = {}) => {
    const response = await fetch(new URL(pathname, appUrl), {
      redirect: "manual",
      ...options,
      headers: { ...options.headers, "x-forwarded-for": TEST_ADDRESS, "x-real-ip": TEST_ADDRESS, cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; ") },
    })
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(";")
      cookies.set(pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1))
    }
    return response
  }
  const { csrfToken } = await (await request("/api/auth/csrf")).json()
  await request("/api/auth/callback/credentials", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ csrfToken, email, password: SEED_USER_PASSWORD }),
  })
  if (!(await (await request("/api/auth/session")).json())?.user) throw new Error(`Could not sign in ${email}`)
  return async (pathname, body, method = "POST") => {
    const response = await request(pathname, {
      method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    })
    return { status: response.status, data: await response.json().catch(() => null) }
  }
}

try {
  await mongoose.connect(MONGODB_URI, { dbName: MONGODB_DB_NAME, serverSelectionTimeoutMS: 15000 })
  const passwordHash = await hash(SEED_USER_PASSWORD, 12)

  for (const { payout, ...account } of ACCOUNTS) {
    let user = await User.findOne({ email: account.email })
    if (!user) {
      const now = new Date()
      user = await User.create({
        role: "customer", ...account, passwordHash,
        accountStatus: "active", promoterStatus: "not_applicable",
        emailVerified: now, acceptedTermsAt: now, acceptedTermsVersion: legal.CURRENT_TERMS_VERSION,
      })
      console.log("created account", account.email)
    }
    if (payout && !(await PromoterAccount.exists({ promoterId: user._id }))) {
      await PromoterAccount.create({
        promoterId: user._id, stripeConnectedAccountId: `acct_fake_${user._id}`,
        countryCode: payout, defaultCurrency: resaleCurrency(payout),
        detailsSubmitted: true, transfersEnabled: true, payoutsEnabled: true, lastSyncedAt: new Date(),
      })
    }
  }

  const sessions = new Map()
  const as = async (name) => {
    if (!sessions.has(name)) sessions.set(name, await signIn(`${name}@tickettock.test`))
    return sessions.get(name)
  }

  for (const [index, listing] of LISTINGS.entries()) {
    const currency = resaleCurrency(listing.countryCode)
    const day = formatInTimeZone(Date.now() + listing.days * 864e5, listing.timeZone, "yyyy-MM-dd")
    const startsAt = fromZonedTime(`${day}T20:00`, listing.timeZone).toISOString()
    const seat = [...listing.name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 400
    const ticketLabel = `Section ${100 + seat}, Row ${String.fromCharCode(65 + index)}, Seat ${10 + index}`
    const lines = [`${listing.venueName}, ${listing.city}`, `${day} 20:00`, ticketLabel]
    const created = await (await as(listing.seller))("/api/mobile/resale/external-listings", {
      platform: "ticketmaster", deliveryMethod: "platform_transfer",
      transferEligible: true, sellerOwnsTicket: true, nameLockedToBuyer: false, isFootballMatch: false,
      event: {
        name: listing.name, venueName: listing.venueName, city: listing.city,
        countryCode: listing.countryCode, timeZone: listing.timeZone, startsAt,
      },
      ticketLabel, platformOrderReference: `DEMO-${1000 + seat}`, currency,
      acquisitionPrice: toMinorUnits(listing.paid, currency),
      listingPrice: toMinorUnits(listing.price, currency),
      pricingStrategy: "fixed_price",
      verificationEvidence: {
        ticketScreenshot: await fakeScreenshot(listing.name, lines),
        purchaseEvidence: await fakeScreenshot("Order confirmation", [...lines, `Paid ${listing.paid} ${currency}`, `Order DEMO-${1000 + seat}`]),
      },
    })
    if (created.data?.error === "ticket_already_listed") {
      console.log("already listed", listing.name)
      continue
    }
    if (!created.data?.success) throw new Error(`${listing.name}: ${created.status} ${JSON.stringify(created.data)}`)
    let state = "waiting for review"
    if (listing.approve) {
      const reviewed = await (await as("admin"))(`/api/admin/external-resale-listings/${created.data.data.listing.id}/review`, {
        decision: "approve", checkedEvidence: true, reviewedStartsAt: startsAt, endsAtLocal: `${day}T23:00`,
      })
      if (!reviewed.data?.ok) throw new Error(`${listing.name}: review ${reviewed.status} ${JSON.stringify(reviewed.data)}`)
      state = "on sale"
    }
    console.log(state.padEnd(18), listing.name)
  }
} catch (error) {
  console.error("Seed failed:", String(error?.message ?? error).replace(/\/\/[^@\s]+@/g, "//***@"))
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
