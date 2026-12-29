// lib/referrals/tockmissionRoutes.ts
//
// Shared request handling for the web (/api/tockmission/*) and app
// (/api/mobile/tockmission/*) TockMission endpoints. Each route only works
// out who is signed in and passes the user id here.

import "server-only"

import { z } from "zod"

import { isStagingDeployment } from "@/lib/deployment/environment"
import { TOCKMISSION_ENABLED } from "@/lib/features"

import {
  ReferralPayoutError,
  createReferralAccountLink,
  withdrawReferralEarnings,
} from "./referralPayouts"
import { getTockMissionSummary } from "./tockmissionData"

export interface RouteResult {
  status: number
  body: unknown
}

function error(code: string, status: number, detail?: string): RouteResult {
  return { status, body: { ok: false, error: detail ? { code, detail } : { code } } }
}

function fromError(caught: unknown, fallback: string): RouteResult {
  if (caught instanceof ReferralPayoutError) {
    return error(caught.code, caught.status)
  }

  console.error(`TockMission ${fallback}:`, caught)

  // Test site only: pass the underlying reason (e.g. Stripe's message) to
  // the page so problems can be diagnosed without server logs.
  const detail =
    isStagingDeployment() && caught instanceof Error
      ? caught.message.slice(0, 300)
      : undefined

  return error(fallback, 500, detail)
}

export async function handleSummary(userId: string | null, locale: string): Promise<RouteResult> {
  if (!TOCKMISSION_ENABLED) return error("not_found", 404)
  if (!userId) return error("authentication_required", 401)

  try {
    return { status: 200, body: { ok: true, data: await getTockMissionSummary(userId, locale) } }
  } catch (caught) {
    return fromError(caught, "tockmission_unavailable")
  }
}

export async function handleWithdraw(userId: string | null): Promise<RouteResult> {
  if (!TOCKMISSION_ENABLED) return error("not_found", 404)
  if (!userId) return error("authentication_required", 401)

  try {
    return { status: 200, body: { ok: true, data: await withdrawReferralEarnings(userId) } }
  } catch (caught) {
    return fromError(caught, "withdrawal_failed")
  }
}

const onboardingSchema = z.object({
  countryCode: z.string().trim().length(2).toUpperCase().nullish(),
})

export async function handleOnboarding(
  userId: string | null,
  request: Request,
  flow: "web" | "mobile",
): Promise<RouteResult> {
  if (!TOCKMISSION_ENABLED) return error("not_found", 404)
  if (!userId) return error("authentication_required", 401)

  let body: unknown = {}

  try {
    body = await request.json()
  } catch {
    // Body is optional for people who already have an account.
  }

  const parsed = onboardingSchema.safeParse(body)

  if (!parsed.success) {
    return error("validation_failed", 422)
  }

  try {
    const url = await createReferralAccountLink({
      userId,
      countryCode: parsed.data.countryCode ?? null,
      flow,
    })

    return { status: 200, body: { ok: true, url } }
  } catch (caught) {
    return fromError(caught, "connect_onboarding_failed")
  }
}
