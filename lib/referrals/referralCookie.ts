// lib/referrals/referralCookie.ts
//
// The referral code remembered before sign-up: set by /r/<CODE> (source
// "link") or by the sign-up form just before Google/Apple sign-in (source
// "signup_field"), then read when the account is created.

import "server-only"

import { cookies } from "next/headers"

import { REFERRAL_COOKIE_NAME, TOCKMISSION_CONFIG } from "./config"
import { normalizeReferralCode } from "./referralCodes"

export type ReferralCookieSource = "link" | "signup_field"

export function serializeReferralCookie(code: string, source: ReferralCookieSource) {
  return `${code}:${source}`
}

export function parseReferralCookie(
  value: string | undefined,
): { code: string; source: ReferralCookieSource } | null {
  if (!value) {
    return null
  }

  const [rawCode, rawSource] = value.split(":")
  const code = normalizeReferralCode(rawCode)

  if (!code) {
    return null
  }

  return { code, source: rawSource === "signup_field" ? "signup_field" : "link" }
}

export const referralCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: TOCKMISSION_CONFIG.linkCookieDays * 24 * 60 * 60,
}

export async function readReferralCookie() {
  try {
    const cookieStore = await cookies()
    return parseReferralCookie(cookieStore.get(REFERRAL_COOKIE_NAME)?.value)
  } catch {
    return null
  }
}

export async function clearReferralCookie() {
  try {
    const cookieStore = await cookies()
    cookieStore.delete(REFERRAL_COOKIE_NAME)
  } catch {
    // Not in a request that can set cookies; the cookie expires on its own.
  }
}
