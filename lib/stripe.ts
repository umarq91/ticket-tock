// lib/stripe.ts

import "server-only"

import Stripe from "stripe"

import {
  assertStripeKeyAllowed,
} from "@/lib/deployment/environment"

const secretKey =
  process.env
    .STRIPE_SECRET_KEY

if (!secretKey) {
  throw new Error(
    "STRIPE_SECRET_KEY is not configured.",
  )
}

// On staging (DEPLOY_ENV=staging), refuses a live key. No effect on live.
assertStripeKeyAllowed(
  secretKey,
)

export const stripe =
  new Stripe(secretKey)
