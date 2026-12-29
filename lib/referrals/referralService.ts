// lib/referrals/referralService.ts
//
// TockMission codes and attribution, backed by the database. Every entry
// point checks TOCKMISSION_ENABLED first and does nothing when it is off.
//
// Attribution rules (lib/referrals/referralCodes.ts checkAttribution):
// one referrer per account, set once at sign-up and never changed; no
// self-referral (same account or same inbox); no circular referrals.

import "server-only"

import { Types } from "mongoose"

import { dbConnect } from "@/lib/dbConnect"
import { TOCKMISSION_ENABLED } from "@/lib/features"
import { syncNotifications } from "@/lib/notifications/sync"
import Referral, { type ReferralSource } from "@/models/Referral"
import User from "@/models/User"

import {
  checkAttribution,
  generateReferralCode,
  getCodeLengthForAttempt,
  normalizeReferralCode,
  type AttributionRefusal,
} from "./referralCodes"

const MAX_CODE_ATTEMPTS = 15
const MAX_ANCESTOR_DEPTH = 50

function isDuplicateKeyError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: number }).code === 11000
  )
}

// Gives the user a referral code if they don't have one yet. Returns it.
export async function ensureReferralCode(userId: string | Types.ObjectId) {
  await dbConnect()

  const existing = await User.findById(userId).select("referralCode").lean()

  if (!existing) {
    throw new Error("user_not_found")
  }

  if (existing.referralCode) {
    return existing.referralCode
  }

  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
    const code = generateReferralCode(getCodeLengthForAttempt(attempt))

    try {
      const result = await User.updateOne(
        { _id: existing._id, referralCode: null },
        { $set: { referralCode: code } },
      )

      if (result.modifiedCount === 1) {
        return code
      }

      // Someone else gave this user a code at the same moment.
      const current = await User.findById(existing._id).select("referralCode").lean()

      if (current?.referralCode) {
        return current.referralCode
      }
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error
      }
      // Code taken by another account: try another.
    }
  }

  throw new Error("referral_code_generation_failed")
}

async function findReferrerByCode(code: string) {
  return User.findOne({ referralCode: code })
    .select("_id email accountStatus referredByUserId")
    .lean()
}

async function getAncestors(referrerId: Types.ObjectId) {
  const ancestors: string[] = []
  let currentId: Types.ObjectId | null = referrerId

  for (let depth = 0; depth < MAX_ANCESTOR_DEPTH && currentId; depth += 1) {
    const current: { referredByUserId: Types.ObjectId | null } | null =
      await User.findById(currentId).select("referredByUserId").lean()

    const parentId: Types.ObjectId | null = current?.referredByUserId ?? null

    if (!parentId) {
      break
    }

    ancestors.push(parentId.toString())
    currentId = parentId
  }

  return ancestors
}

// For sign-up forms: is this code usable by someone signing up with this
// email? Returns null when fine, or the reason it isn't. A new account has
// no id yet, so only the code and inbox rules can apply.
export async function checkReferralCodeForSignup({
  code,
  email,
}: {
  code: unknown
  email: string
}): Promise<AttributionRefusal | null> {
  if (!TOCKMISSION_ENABLED) {
    return null
  }

  const normalized = normalizeReferralCode(code)

  if (!normalized) {
    return "invalid_code"
  }

  await dbConnect()

  const referrer = await findReferrerByCode(normalized)

  return checkAttribution({
    user: { id: "new-account", email, referredByUserId: null },
    referrer: referrer
      ? {
        id: referrer._id.toString(),
        email: referrer.email,
        accountStatus: referrer.accountStatus,
      }
      : null,
    referrerAncestors: [],
  })
}

export async function attributeReferral({
  userId,
  code,
  source,
}: {
  userId: string | Types.ObjectId
  code: unknown
  source: ReferralSource
}): Promise<{ ok: true; referrerId: string } | { ok: false; reason: AttributionRefusal }> {
  const normalized = normalizeReferralCode(code)

  if (!normalized) {
    return { ok: false, reason: "invalid_code" }
  }

  await dbConnect()

  const user = await User.findById(userId)
    .select("_id email role referredByUserId")
    .lean()

  if (!user) {
    throw new Error("user_not_found")
  }

  const referrer = await findReferrerByCode(normalized)

  const refusal = checkAttribution({
    user: {
      id: user._id.toString(),
      email: user.email,
      referredByUserId: user.referredByUserId?.toString() ?? null,
    },
    referrer: referrer
      ? {
        id: referrer._id.toString(),
        email: referrer.email,
        accountStatus: referrer.accountStatus,
      }
      : null,
    referrerAncestors: referrer ? await getAncestors(referrer._id) : [],
  })

  if (refusal || !referrer) {
    return { ok: false, reason: refusal ?? "code_not_found" }
  }

  const attributedAt = new Date()

  // The unique index on referredUserId makes this the single point where a
  // referrer is fixed: a second attempt fails here, never overwrites.
  let referral

  try {
    referral = await Referral.create({
      kind: "user",
      referrerId: referrer._id,
      referredUserId: user._id,
      code: normalized,
      source,
      eventId: null,
      referredRole: user.role,
      attributedAt,
    })
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return { ok: false, reason: "already_referred" }
    }
    throw error
  }

  const updated = await User.updateOne(
    { _id: user._id, referredByUserId: null },
    { $set: { referredByUserId: referrer._id, referralAttributedAt: attributedAt } },
  )

  if (updated.modifiedCount !== 1) {
    await Referral.deleteOne({ _id: referral._id })
    return { ok: false, reason: "already_referred" }
  }

  await syncNotifications("referral", referral._id)

  return { ok: true, referrerId: referrer._id.toString() }
}

// Called right after an account is created, on every sign-up path. Gives
// the new account its own code and, if a code was entered or picked up
// from a link, records who referred it. Never throws: a TockMission problem
// must not stop someone signing up.
export async function applyReferralOnSignup({
  userId,
  code,
  source,
}: {
  userId: string | Types.ObjectId
  code: unknown
  source: ReferralSource
}) {
  if (!TOCKMISSION_ENABLED) {
    return
  }

  try {
    await ensureReferralCode(userId)

    if (code !== null && code !== undefined && code !== "") {
      const result = await attributeReferral({ userId, code, source })

      if (!result.ok) {
        console.info("TockMission referral not applied:", { userId: userId.toString(), reason: result.reason })
      }
    }
  } catch (error) {
    console.error("TockMission sign-up step failed:", error)
  }
}
