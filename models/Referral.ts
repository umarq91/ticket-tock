// models/Referral.ts
//
// TockMission: one row per referred account (collection "referrals").
//
// kind "user" is the referral program: a person signs up with someone's
// code and stays attributed to them for good. Phase 2 (RRPP per-ticket
// commission with per-event codes) will add kind "rrpp_event" rows with an
// eventId; nothing else in this collection needs to change for that.

import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

export const REFERRAL_KINDS = [
  "user",
  // Phase 2, not built: "rrpp_event"
] as const

export const REFERRAL_SOURCES = [
  "signup_field",
  "link",
  "admin",
] as const

export type ReferralKind = (typeof REFERRAL_KINDS)[number]
export type ReferralSource = (typeof REFERRAL_SOURCES)[number]

export interface IReferral {
  kind: ReferralKind
  referrerId: Types.ObjectId
  referredUserId: Types.ObjectId
  code: string
  source: ReferralSource
  // Phase 2: per-event RRPP codes.
  eventId: Types.ObjectId | null
  // Role of the referred account at sign-up.
  referredRole: string
  attributedAt: Date
  createdAt: Date
  updatedAt: Date
}

const ReferralSchema = new Schema<IReferral>(
  {
    kind: { type: String, enum: REFERRAL_KINDS, required: true, default: "user" },
    referrerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    referredUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    source: { type: String, enum: REFERRAL_SOURCES, required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", default: null },
    referredRole: { type: String, required: true },
    attributedAt: { type: Date, required: true },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: "referrals",
  },
)

// One referrer per account, set once.
ReferralSchema.index(
  { referredUserId: 1, kind: 1 },
  { unique: true, partialFilterExpression: { kind: "user" } },
)

const Referral =
  (models.Referral as Model<IReferral> | undefined) ??
  model<IReferral>("Referral", ReferralSchema)

export default Referral
