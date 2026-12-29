import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

import {
  COMMERCE_CURRENCIES,
  DISPUTE_STATUSES,
  type CommerceCurrency,
  type DisputeStatus,
} from "@/types/commerce"

export interface IStripeDispute {
  stripeDisputeId: string
  stripeChargeId: string

  orderId: Types.ObjectId
  paymentId: Types.ObjectId
  customerId: Types.ObjectId
  promoterId: Types.ObjectId
  eventId: Types.ObjectId

  amount: number
  providerExposure: number
  disputeFee: number

  currency: CommerceCurrency

  reason: string
  status: DisputeStatus

  evidenceDueBy:
  | Date
  | null

  requiresRecovery: boolean

  disputeLedgerEntryId:
  | Types.ObjectId
  | null

  disputeWonLedgerEntryId:
  | Types.ObjectId
  | null

  disputeFeeLedgerEntryId:
  | Types.ObjectId
  | null

  disputeFeeWonLedgerEntryId:
  | Types.ObjectId
  | null

  resolvedAt:
  | Date
  | null

  createdAt: Date
  updatedAt: Date
}

const StripeDisputeSchema =
  new Schema<IStripeDispute>(
    {
      stripeDisputeId: {
        type: String,
        required: true,
        unique: true,
        trim: true,
      },

      stripeChargeId: {
        type: String,
        required: true,
        index: true,
        trim: true,
      },

      orderId: {
        type:
          Schema.Types.ObjectId,
        ref: "Order",
        required: true,
        index: true,
      },

      paymentId: {
        type:
          Schema.Types.ObjectId,
        ref: "Payment",
        required: true,
        index: true,
      },

      customerId: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      promoterId: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      eventId: {
        type:
          Schema.Types.ObjectId,
        ref: "Event",
        required: true,
        index: true,
      },

      amount: {
        type: Number,
        required: true,
        min: 1,
      },

      providerExposure: {
        type: Number,
        required: true,
        min: 0,
      },

      disputeFee: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },

      currency: {
        type: String,
        enum:
          COMMERCE_CURRENCIES,
        required: true,
      },

      reason: {
        type: String,
        required: true,
        trim: true,
      },

      status: {
        type: String,
        enum:
          DISPUTE_STATUSES,
        required: true,
        index: true,
      },

      evidenceDueBy: {
        type: Date,
        default: null,
      },

      requiresRecovery: {
        type: Boolean,
        required: true,
        default: false,
      },

      disputeLedgerEntryId: {
        type:
          Schema.Types.ObjectId,
        ref: "LedgerEntry",
        default: null,
      },

      disputeWonLedgerEntryId: {
        type:
          Schema.Types.ObjectId,
        ref: "LedgerEntry",
        default: null,
      },

      disputeFeeLedgerEntryId: {
        type:
          Schema.Types.ObjectId,
        ref: "LedgerEntry",
        default: null,
      },

      disputeFeeWonLedgerEntryId: {
        type:
          Schema.Types.ObjectId,
        ref: "LedgerEntry",
        default: null,
      },

      resolvedAt: {
        type: Date,
        default: null,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  )

StripeDisputeSchema.index({
  promoterId: 1,
  status: 1,
  createdAt: -1,
})

StripeDisputeSchema.index({
  orderId: 1,
  createdAt: -1,
})

const StripeDispute =
  (models.StripeDispute as
    | Model<IStripeDispute>
    | undefined) ??
  model<IStripeDispute>(
    "StripeDispute",
    StripeDisputeSchema,
  )

export default StripeDispute