// scripts/seed-dev.mjs
//
// Sample accounts and events for a DEVELOPMENT database: npm run seed:dev
// Reads .env.local. Refuses any database whose name doesn't contain "dev".
// Safe to run again: anything that already exists is left alone.
// All accounts use SEED_USER_PASSWORD from .env.local.

import fs from "node:fs"
import Module, { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")

// Load the app's own TypeScript models and pricing rules.
const originalResolve = Module._resolveFilename
Module._resolveFilename = function resolve(request, ...rest) {
  return originalResolve.call(
    this,
    request.startsWith("@/") ? path.join(root, request.slice(2)) : request,
    ...rest,
  )
}
Module._extensions[".ts"] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  })
  module._compile(outputText, filename)
}

process.loadEnvFile(path.join(root, ".env.local"))

const { MONGODB_URI, MONGODB_DB_NAME, SEED_USER_PASSWORD } = process.env

if (!MONGODB_URI || !MONGODB_DB_NAME?.toLowerCase().includes("dev")) {
  throw new Error('Refusing to seed: MONGODB_DB_NAME must contain "dev".')
}
if (!SEED_USER_PASSWORD) {
  throw new Error("Set SEED_USER_PASSWORD in .env.local first.")
}

const mongoose = require("mongoose")
const { hash } = require("bcryptjs")
const User = require("@/models/User.ts").default
const Venue = require("@/models/Venue.ts").default
const Event = require("@/models/Event.ts").default
const TicketTier = require("@/models/TicketTier.ts").default
const PriceDropSchedule = require("@/models/PriceDropSchedule.ts").default
const { buildPriceDropStrategy } = require("@/lib/pricing/buildPriceDropStrategy.ts")
const { calculateNextDropAt } = require("@/lib/pricing/calculateNextDropAt.ts")
const legal = require("@/lib/legal.ts")

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const now = new Date()
const at = offset => new Date(now.getTime() + offset)

const ACCOUNTS = [
  { name: "Test Customer", email: "customer@tickettock.test", role: "customer" },
  { name: "Test Promoter", email: "promoter@tickettock.test", role: "promoter" },
  { name: "Test Rep", email: "rep@tickettock.test", role: "rep" },
  { name: "Test Admin", email: "admin@tickettock.test", role: "admin" },
]

const VENUES = [
  { name: "Sala Demo Centro", slug: "sala-demo-centro", addressLine1: "Avenida Juárez 100", coordinates: [-99.1467, 19.4347], capacity: 800 },
  { name: "Arena Demo Oriente", slug: "arena-demo-oriente", addressLine1: "Avenida Insurgentes Sur 2000", coordinates: [-99.1837, 19.3467], capacity: 5000 },
]

// Prices are in Mexican pesos. dropEveryHours is not set
// directly: it follows from the strategy and how long the drops run.
const EVENTS = [
  { slug: "demo-indie-night", en: "Demo Indie Night", es: "Noche Indie Demo", category: "concerts", venue: 0, days: 5, featured: true,
    tiers: [["General", 500, 180, 300, "gentle_glide"], ["VIP", 1200, 600, 50, "big_steps"]] },
  { slug: "demo-comedy-special", en: "Demo Comedy Special", es: "Especial de Comedia Demo", category: "comedy", venue: 0, days: 2,
    tiers: [["General", 360, 120, 200, "gentle_glide"]] },
  { slug: "demo-electronic-party", en: "Demo Electronic Party", es: "Fiesta Electrónica Demo", category: "nightlife", venue: 1, days: 9, minimumAge: 18,
    tiers: [["Early entry", 400, 200, 400, "big_steps"], ["General", 560, 280, 1000, "final_rush"]] },
  { slug: "demo-family-theatre", en: "Demo Family Theatre", es: "Teatro Familiar Demo", category: "family", venue: 0, days: 16,
    tiers: [["General (fixed price)", 240, 240, 250, null]] },
  { slug: "demo-summer-festival", en: "Demo Summer Festival", es: "Festival de Verano Demo", category: "festivals", venue: 1, days: 40, featured: true,
    tiers: [["General", 1500, 800, 3000, "gentle_glide"], ["VIP", 3000, 1800, 200, "gentle_glide"]] },
  { slug: "demo-almost-sold-out", en: "Demo Almost Sold Out", es: "Demo Casi Agotado", category: "theater", venue: 0, days: 4,
    tiers: [["Last seats", 440, 220, 4, "big_steps"]] },
]

const localized = (en, es, build) => ({
  en: build(en),
  es: build(es),
})

async function createEvent(input, promoter, venue) {
  const startsAt = at(input.days * DAY)
  const text = (title, description) => ({
    title,
    shortDescription: description,
    description,
    translationSource: "manual",
    translationStatus: "ready",
    updatedAt: now,
  })

  const session = await mongoose.startSession()
  try {
    await session.withTransaction(async () => {
      const event = new Event({
        promoterId: promoter._id,
        venueId: venue._id,
        slug: input.slug,
        sourceLocale: "en",
        content: {
          en: text(input.en, "Sample event for testing Ticket-Tock. Not a real show."),
          es: text(input.es, "Evento de ejemplo para probar Ticket-Tock. No es un show real."),
        },
        category: input.category,
        status: "published",
        visibility: "public",
        translationStatus: "complete",
        featured: input.featured ?? false,
        minimumAge: input.minimumAge ?? null,
        ticketsRemainingDisplay: "shown",
        startsAt,
        endsAt: new Date(startsAt.getTime() + 4 * HOUR),
        doorsOpenAt: new Date(startsAt.getTime() - HOUR),
        location: {
          venueName: venue.name,
          addressLine1: venue.addressLine1,
          city: venue.city,
          region: venue.region,
          country: venue.country,
          countryCode: venue.countryCode,
          timezone: venue.timezone,
          geo: venue.geo,
        },
        salesStartAt: at(-DAY),
        salesEndAt: startsAt,
        submittedAt: at(-DAY),
        publishedAt: at(-DAY),
      })
      await event.save({ session })

      for (const [index, [name, originalPrice, minimumPrice, totalQuantity, strategy]] of input.tiers.entries()) {
        const tier = new TicketTier({
          eventId: event._id,
          promoterId: promoter._id,
          sourceLocale: "en",
          content: localized(name, name, value => ({ name: value, description: "" })),
          translationStatus: "complete",
          currency: "MXN",
          originalPrice,
          currentPrice: originalPrice,
          minimumPrice,
          platformCommissionRateBps: promoter.platformCommissionRateBps ?? 700,
          totalQuantity,
          maximumPurchase: Math.min(10, totalQuantity),
          salesStartAt: event.salesStartAt,
          salesEndAt: event.salesEndAt,
          status: "active",
          displayOrder: index,
        })
        await tier.save({ session })

        if (!strategy) continue

        const plan = buildPriceDropStrategy({
          strategy, originalPrice, minimumPrice, startAt: now, endAt: startsAt,
        })
        const schedule = new PriceDropSchedule({
          eventId: event._id,
          ticketTierId: tier._id,
          promoterId: promoter._id,
          status: "active",
          strategy: plan.strategy,
          trigger: plan.trigger,
          dropType: plan.dropType,
          dropValue: plan.dropValue,
          intervalMinutes: plan.intervalMinutes,
          maximumDrops: plan.maximumDrops,
          startAt: plan.startAt,
          endAt: plan.endAt,
          nextDropAt: calculateNextDropAt({
            from: plan.startAt, intervalMinutes: plan.intervalMinutes, endAt: plan.endAt,
          }),
        })
        await schedule.save({ session })
        tier.pricingScheduleId = schedule._id
        await tier.save({ session })
      }
    })
  } finally {
    await session.endSession()
  }
}

try {
  await mongoose.connect(MONGODB_URI, {
    dbName: MONGODB_DB_NAME,
    serverSelectionTimeoutMS: 15000,
  })
  await Promise.all([User, Venue, Event, TicketTier, PriceDropSchedule].map(m => m.init()))

  const passwordHash = await hash(SEED_USER_PASSWORD, 12)
  const users = {}
  for (const account of ACCOUNTS) {
    let user = await User.findOne({ email: account.email })
    const isPromoter = account.role === "promoter"
    if (!user) {
      user = await User.create({
        ...account,
        passwordHash,
        accountStatus: "active",
        promoterStatus: isPromoter ? "approved" : "not_applicable",
        customerServiceFeeRateBps: isPromoter ? 1100 : null,
        platformCommissionRateBps: isPromoter ? 700 : null,
        emailVerified: now,
        acceptedTermsAt: now,
        acceptedTermsVersion: legal.CURRENT_TERMS_VERSION,
        acceptedPromoterTermsAt: isPromoter ? now : null,
        acceptedPromoterTermsVersion: isPromoter ? legal.CURRENT_PROMOTER_TERMS_VERSION : null,
      })
      console.log("created account", account.email)
    }
    users[account.role] = user
  }

  const venues = []
  for (const { coordinates, ...input } of VENUES) {
    const key = { promoterId: users.promoter._id, slug: input.slug }
    venues.push(
      (await Venue.findOne(key)) ??
        (await Venue.create({
          ...key,
          ...input,
          address: `${input.addressLine1}, Ciudad de México, Mexico`,
          city: "Ciudad de México",
          region: "Ciudad de México",
          country: "Mexico",
          countryCode: "MX",
          timezone: "America/Mexico_City",
          geo: { type: "Point", coordinates },
        })),
    )
  }

  for (const input of EVENTS) {
    if (await Event.exists({ slug: input.slug })) continue
    await createEvent(input, users.promoter, venues[input.venue])
    console.log("created event", input.slug)
  }

  console.log("Done:", await User.countDocuments(), "accounts,", await Event.countDocuments(), "events,", await TicketTier.countDocuments(), "ticket types")
} catch (error) {
  console.error("Seed failed:", String(error?.message ?? error).replace(/\/\/[^@\s]+@/g, "//***@"))
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
