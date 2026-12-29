// models/ReferralEarning.ts
//
// TockMission ledger (collection "referral_earnings"). One row per referrer
// per paid order per reason. Amounts are USD cents (TicketTock's Stripe
// balance settles in USD); the order's own currency amounts are kept in the
// breakdown.
//
// status: pending → available → paid, or reversed. It is always derived
// from the amounts (lib/referrals/balance.ts deriveEarningStatus), never set
// by hand, so it can't drift from the money.

import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

import type { ReferralEarningBreakdown } from "@/lib/referrals/calculateReferralEarning"

export const REFERRAL_EARNING_STATUSES = [
  "pending",
  "available",
  "paid",
  "reversed",
] as const

export const REFERRAL_EARNING_SOURCES = [
  // The referred person bought tickets.
  "referred_buyer",
  // Tickets were sold to an event run by a referred promoter.
  "referred_promoter_event",
  // Phase 2, not built: "rrpp_ticket"
] as const

export type ReferralEarningStatusValue = (typeof REFERRAL_EARNING_STATUSES)[number]
export type ReferralEarningSource = (typeof REFERRAL_EARNING_SOURCES)[number]

export interface IReferralReversal {
  amount: number
  reason: string
  createdAt: Date
}

export interface IReferralEarning {
  referrerId: Types.ObjectId
  referralId: Types.ObjectId
  // The referred account this earning comes from (buyer or promoter).
  referredUserId: Types.ObjectId
  source: ReferralEarningSource

  orderId: Types.ObjectId
  paymentId: Types.ObjectId
  eventId: Types.ObjectId
  promoterId: Types.ObjectId

  currency: "USD"
  amount: number
  reversedAmount: number
  paidAmount: number
  clawbackRecovered: number

  status: ReferralEarningStatusValue
  breakdown: ReferralEarningBreakdown

  eventEndAt: Date
  availableAt: Date
  releasedAt: Date | null

  heldByAdmin: boolean
  heldReason: string | null
  manuallyReversed: boolean
  adminNote: string | null

  reversals: IReferralReversal[]
  payoutIds: Types.ObjectId[]

  idempotencyKey: string
  createdAt: Date
  updatedAt: Date
}

const ReversalSchema = new Schema<IReferralReversal>(
  {
    amount: { type: Number, required: true },
    reason: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
  { _id: false },
)

const nonNegativeInteger = {
  validator: (value: number) => Number.isInteger(value) && value >= 0,
  message: "Amounts must be whole, non-negative cents.",
}

const ReferralEarningSchema = new Schema<IReferralEarning>(
  {
    referrerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    referralId: { type: Schema.Types.ObjectId, ref: "Referral", required: true },
    referredUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    source: { type: String, enum: REFERRAL_EARNING_SOURCES, required: true },

    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    paymentId: { type: Schema.Types.ObjectId, ref: "Payment", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", required: true },
    promoterId: { type: Schema.Types.ObjectId, ref: "User", required: true },

    currency: { type: String, enum: ["USD"], required: true, default: "USD" },
    amount: { type: Number, required: true, validate: nonNegativeInteger },
    reversedAmount: { type: Number, required: true, default: 0, validate: nonNegativeInteger },
    paidAmount: { type: Number, required: true, default: 0, validate: nonNegativeInteger },
    clawbackRecovered: { type: Number, required: true, default: 0, validate: nonNegativeInteger },

    status: { type: String, enum: REFERRAL_EARNING_STATUSES, required: true, default: "pending" },
    breakdown: { type: Schema.Types.Mixed, required: true },

    eventEndAt: { type: Date, required: true },
    availableAt: { type: Date, required: true },
    releasedAt: { type: Date, default: null },

    heldByAdmin: { type: Boolean, required: true, default: false },
    heldReason: { type: String, default: null, trim: true, maxlength: 500 },
    manuallyReversed: { type: Boolean, required: true, default: false },
    adminNote: { type: String, default: null, trim: true, maxlength: 500 },

    reversals: { type: [ReversalSchema], default: [] },
    payoutIds: [{ type: Schema.Types.ObjectId, ref: "ReferralPayout" }],

    idempotencyKey: { type: String, required: true, unique: true, immutable: true },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: "referral_earnings",
  },
)

ReferralEarningSchema.index({ referrerId: 1, createdAt: -1 })
ReferralEarningSchema.index({ orderId: 1 })
ReferralEarningSchema.index({ status: 1, availableAt: 1 })

const ReferralEarning =
  (models.ReferralEarning as Model<IReferralEarning> | undefined) ??
  model<IReferralEarning>("ReferralEarning", ReferralEarningSchema)

export default ReferralEarning
