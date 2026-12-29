// models/Settlement.ts

import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

import {
  COMMERCE_CURRENCIES,
  SETTLEMENT_STATUSES,
  type CommerceCurrency,
  type SettlementStatus,
} from "@/types/commerce"

export interface ISettlement {
  settlementNumber: string
  promoterId: Types.ObjectId

  ledgerEntryIds:
  Types.ObjectId[]

  currency: CommerceCurrency

  grossSales: number
  platformCommission: number
  processingFees: number
  taxTotal: number
  refundTotal: number
  disputeTotal: number
  adjustmentTotal: number

  transferAmount: number

  status: SettlementStatus

  eligibleAt: Date

  stripeConnectedAccountId:
  string

  stripeTransferId:
  | string
  | null

  stripeTransferReversalIds:
  string[]

  // "global_payouts" settlements are paid with a Stripe OutboundPayment to
  // the producer's bank instead of a Connect transfer.
  payoutRoute:
  | "connect"
  | "global_payouts"
  | "manual_bank"

  outboundPaymentId:
  | string
  | null

  // Every OutboundPayment ever created for this settlement, oldest first.
  // A new one is only created after the previous one failed or was
  // returned, so the producer is never paid twice.
  outboundPaymentIds:
  string[]

  idempotencyKey: string

  failureCode:
  | string
  | null

  failureMessage:
  | string
  | null

  processingStartedAt:
  | Date
  | null

  transferredAt:
  | Date
  | null

  // Manual bank transfer only: when an admin marked it paid, who, and the
  // bank/Wise reference they typed in.
  manualPaidAt:
  | Date
  | null

  manualPaidBy:
  | string
  | null

  manualReference:
  | string
  | null

  reversedAt:
  | Date
  | null

  createdAt: Date
  updatedAt: Date
}

const SettlementSchema =
  new Schema<ISettlement>(
    {
      settlementNumber: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        uppercase: true,
      },

      promoterId: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      ledgerEntryIds: {
        type: [
          {
            type:
              Schema.Types.ObjectId,
            ref: "LedgerEntry",
            required: true,
          },
        ],
        required: true,
        validate: {
          validator(
            values:
              Types.ObjectId[],
          ) {
            return (
              values.length > 0
            )
          },
          message:
            "A settlement requires at least one ledger entry.",
        },
      },

      currency: {
        type: String,
        enum:
          COMMERCE_CURRENCIES,
        required: true,
      },

      grossSales: {
        type: Number,
        required: true,
        min: 0,
      },

      platformCommission: {
        type: Number,
        required: true,
        min: 0,
      },

      processingFees: {
        type: Number,
        required: true,
        min: 0,
      },

      taxTotal: {
        type: Number,
        required: true,
        min: 0,
      },

      refundTotal: {
        type: Number,
        required: true,
        min: 0,
      },

      disputeTotal: {
        type: Number,
        required: true,
        min: 0,
      },

      adjustmentTotal: {
        type: Number,
        required: true,
        default: 0,
      },

      transferAmount: {
        type: Number,
        required: true,
        min: 0,
      },

      status: {
        type: String,
        enum:
          SETTLEMENT_STATUSES,
        required: true,
        default: "draft",
        index: true,
      },

      eligibleAt: {
        type: Date,
        required: true,
        index: true,
      },

      stripeConnectedAccountId: {
        type: String,
        required: true,
        trim: true,
      },

      stripeTransferId: {
        type: String,
        default: null,
      },

      payoutRoute: {
        type: String,
        enum: [
          "connect",
          "global_payouts",
          "manual_bank",
        ],
        required: true,
        default: "connect",
      },

      outboundPaymentId: {
        type: String,
        default: null,
      },

      outboundPaymentIds: {
        type: [String],
        required: true,
        default: [],
      },

      stripeTransferReversalIds: {
        type: [String],
        default: [],
      },

      idempotencyKey: {
        type: String,
        required: true,
        unique: true,
        trim: true,
      },

      failureCode: {
        type: String,
        default: null,
      },

      failureMessage: {
        type: String,
        default: null,
      },

      processingStartedAt: {
        type: Date,
        default: null,
      },

      transferredAt: {
        type: Date,
        default: null,
      },

      manualPaidAt: {
        type: Date,
        default: null,
      },

      manualPaidBy: {
        type: String,
        default: null,
      },

      manualReference: {
        type: String,
        default: null,
        trim: true,
      },

      reversedAt: {
        type: Date,
        default: null,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  )

SettlementSchema.index({
  promoterId: 1,
  currency: 1,
  status: 1,
  eligibleAt: 1,
})

SettlementSchema.index(
  {
    stripeTransferId: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      stripeTransferId: {
        $type: "string",
      },
    },
  },
)

const Settlement =
  (models.Settlement as
    | Model<ISettlement>
    | undefined) ??
  model<ISettlement>(
    "Settlement",
    SettlementSchema,
  )

export default Settlement