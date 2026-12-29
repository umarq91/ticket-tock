// scripts/stripe-forward-dev.mjs
//
// Local development only: npm run stripe:forward (next to npm run dev).
// Stripe can't reach localhost, so this checks the Stripe TEST account every
// few seconds and passes new events to the local webhook, signed with
// STRIPE_WEBHOOK_SECRET from .env.local. Refuses live keys and non-local URLs.

import path from "node:path"
import { fileURLToPath } from "node:url"
import Stripe from "stripe"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
process.loadEnvFile(path.join(root, ".env.local"))

const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET } = process.env
// Always this Mac: APP_URL may be a public tunnel address.
const LOCAL_APP_URL = process.env.STRIPE_FORWARD_URL ?? "http://localhost:3001"

if (!STRIPE_SECRET_KEY?.startsWith("sk_test_")) {
  throw new Error("STRIPE_SECRET_KEY must be a test key (sk_test_).")
}
if (!STRIPE_WEBHOOK_SECRET) {
  throw new Error("STRIPE_WEBHOOK_SECRET is not set.")
}
const target = new URL("/api/stripe/webhook", LOCAL_APP_URL)
if (!["localhost", "127.0.0.1"].includes(target.hostname)) {
  throw new Error("STRIPE_FORWARD_URL must be a localhost address.")
}

// Event types handled by app/api/stripe/webhook/route.ts.
const TYPES = [
  "checkout.session.completed",
  "checkout.session.expired",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "payment_intent.payment_failed",
  "refund.created",
  "refund.updated",
  "refund.failed",
  "charge.dispute.created",
  "charge.dispute.updated",
  "charge.dispute.closed",
  "charge.dispute.funds_reinstated",
]
const POLL_MS = 3000
const LOOK_BACK_SECONDS = 15 * 60
const MAX_ATTEMPTS = 5

const stripe = new Stripe(STRIPE_SECRET_KEY)
const attempts = new Map()

async function forward(event) {
  const payload = JSON.stringify(event)
  const response = await fetch(target, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "stripe-signature": stripe.webhooks.generateTestHeaderString({
        payload,
        secret: STRIPE_WEBHOOK_SECRET,
      }),
    },
    body: payload,
  })
  console.log(new Date().toLocaleTimeString(), response.status, event.type, event.id)
  return response.ok
}

console.log("Forwarding Stripe test events to", target.href)

for (;;) {
  try {
    const events = await stripe.events
      .list({
        types: TYPES,
        created: { gte: Math.floor(Date.now() / 1000) - LOOK_BACK_SECONDS },
        limit: 100,
      })
      .autoPagingToArray({ limit: 500 })

    for (const event of events.reverse()) {
      const tried = attempts.get(event.id) ?? 0
      if (tried >= MAX_ATTEMPTS) continue
      attempts.set(event.id, (await forward(event)) ? MAX_ATTEMPTS : tried + 1)
    }
  } catch (error) {
    console.error("Will retry:", error.message)
  }
  await new Promise(resolve => setTimeout(resolve, POLL_MS))
}
