// lib/referrals/referralCodes.ts
//
// TockMission referral codes: "TOCK-" + 4 characters (e.g. TOCK-7F3K).
// The alphabet leaves out look-alikes (0/O, 1/I/L) so codes survive being
// read aloud or typed from a screenshot. 31^4 ≈ 920,000 codes; on repeated
// collisions the generator moves to 5, then 6 characters.
//
// Pure helpers, no database: the tests load this file directly.

import { randomInt } from "node:crypto"

import { TOCKMISSION_CONFIG } from "./config"

export const REFERRAL_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"

export function generateReferralCode(
  length = 4,
  random: (max: number) => number = randomInt,
) {
  let body = ""

  for (let index = 0; index < length; index += 1) {
    body += REFERRAL_CODE_ALPHABET[random(REFERRAL_CODE_ALPHABET.length)]
  }

  return `${TOCKMISSION_CONFIG.codePrefix}${body}`
}

// Length to try for a given attempt number (0-based).
export function getCodeLengthForAttempt(attempt: number) {
  if (attempt < 5) return 4
  if (attempt < 10) return 5
  return 6
}

const CODE_BODY = new RegExp(`^[${REFERRAL_CODE_ALPHABET}]{4,6}$`)

// Accepts "TOCK-7F3K", "tock 7f3k", "tock7f3k" or just "7F3K". Returns the
// canonical code, or null when it can't be a TockMission code.
export function normalizeReferralCode(value: unknown): string | null {
  if (typeof value !== "string") {
    return null
  }

  let body = value.trim().toUpperCase().replace(/[\s_-]+/g, "")

  if (body.startsWith("TOCK")) {
    body = body.slice(4)
  }

  if (!CODE_BODY.test(body)) {
    return null
  }

  return `${TOCKMISSION_CONFIG.codePrefix}${body}`
}

export function buildReferralLink(appUrl: string, code: string) {
  return `${appUrl.replace(/\/+$/, "")}${TOCKMISSION_CONFIG.linkPath}${encodeURIComponent(code)}`
}

// Two addresses that reach the same inbox: Gmail ignores dots and anything
// after "+", other providers ignore "+tags". Used to stop people referring
// themselves with a second account.
export function getInboxIdentity(email: string) {
  const [rawLocal = "", rawDomain = ""] = email.trim().toLowerCase().split("@")
  let domain = rawDomain === "googlemail.com" ? "gmail.com" : rawDomain
  let local = rawLocal.split("+")[0] ?? ""

  if (domain === "gmail.com") {
    local = local.replace(/\./g, "")
  }

  domain = domain.replace(/\.+$/, "")

  return `${local}@${domain}`
}

export type AttributionRefusal =
  | "invalid_code"
  | "code_not_found"
  | "self_referral"
  | "circular_referral"
  | "already_referred"
  | "referrer_inactive"

export interface AttributionCandidate {
  user: {
    id: string
    email: string
    referredByUserId: string | null
  }
  referrer: {
    id: string
    email: string
    accountStatus: string
  } | null
  // The referrer's chain upwards (referrer's referrer, and so on), as
  // user ids, nearest first.
  referrerAncestors: string[]
}

// Every rule a referral must pass, in one place. Returns null when the
// referral may be recorded.
export function checkAttribution({
  user,
  referrer,
  referrerAncestors,
}: AttributionCandidate): AttributionRefusal | null {
  if (user.referredByUserId) {
    return "already_referred"
  }

  if (!referrer) {
    return "code_not_found"
  }

  if (referrer.id === user.id) {
    return "self_referral"
  }

  if (getInboxIdentity(referrer.email) === getInboxIdentity(user.email)) {
    return "self_referral"
  }

  if (referrerAncestors.includes(user.id)) {
    return "circular_referral"
  }

  if (referrer.accountStatus !== "active") {
    return "referrer_inactive"
  }

  return null
}
