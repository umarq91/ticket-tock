// models/ReferralPayout.ts
//
// TockMission withdrawals (collection "referral_payouts"). Paid with a
// Stripe transfer in USD from TicketTock's balance to the referrer's
// connected account (Stripe Connect Express; promoters reuse the account
// they already have, see PromoterAccount). Stripe's own payout costs are
// absorbed by TicketTock, not taken from the referrer.

import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

export const REFERRAL_PAYOUT_STATUSES = [
  "processing",
  // Closed bank-transfer payouts: only on old withdrawals.
  "awaiting_manual",
  "paid",
  "failed",
] as const

export type ReferralPayoutStatus = (typeof REFERRAL_PAYOUT_STATUSES)[number]

export interface IReferralPayoutAllocation {
  earningId: Types.ObjectId
  paidIncrease: number
  clawbackIncrease: number
}

export interface IReferralPayout {
  referrerId: Types.ObjectId
  currency: "USD"
  amount: number
  clawbackRecovered: number
  status: ReferralPayoutStatus
  stripeConnectedAccountId: string
  stripeTransferId: string | null
  allocations: IReferralPayoutAllocation[]
  failureCode: string | null
  paidAt: Date | null
  // Manual bank transfer only: the admin who marked it paid and the
  // bank/Wise reference they typed in.
  manualPaidBy: string | null
  manualReference: string | null
  createdAt: Date
  updatedAt: Date
}

const AllocationSchema = new Schema<IReferralPayoutAllocation>(
  {
    earningId: { type: Schema.Types.ObjectId, ref: "ReferralEarning", required: true },
    paidIncrease: { type: Number, required: true },
    clawbackIncrease: { type: Number, required: true },
  },
  { _id: false },
)

const ReferralPayoutSchema = new Schema<IReferralPayout>(
  {
    referrerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    currency: { type: String, enum: ["USD"], required: true, default: "USD" },
    amount: { type: Number, required: true, min: 1 },
    clawbackRecovered: { type: Number, required: true, default: 0, min: 0 },
    status: { type: String, enum: REFERRAL_PAYOUT_STATUSES, required: true, default: "processing" },
    stripeConnectedAccountId: { type: String, required: true },
    stripeTransferId: { type: String, default: null },
    allocations: { type: [AllocationSchema], default: [] },
    failureCode: { type: String, default: null },
    paidAt: { type: Date, default: null },
    manualPaidBy: { type: String, default: null },
    manualReference: { type: String, default: null, trim: true },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: "referral_payouts",
  },
)

ReferralPayoutSchema.index({ referrerId: 1, createdAt: -1 })

// Only one withdrawal in flight per person: a double tap can't pay twice.
ReferralPayoutSchema.index(
  { referrerId: 1 },
  { unique: true, partialFilterExpression: { status: "processing" }, name: "one_processing_payout_per_referrer" },
)

const ReferralPayout =
  (models.ReferralPayout as Model<IReferralPayout> | undefined) ??
  model<IReferralPayout>("ReferralPayout", ReferralPayoutSchema)

export default ReferralPayout
