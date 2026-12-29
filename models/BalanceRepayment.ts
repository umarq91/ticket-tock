import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

import {
  COMMERCE_CURRENCIES,
  type CommerceCurrency,
} from "@/types/commerce"

export const BALANCE_REPAYMENT_STATUSES =
  [
    "pending",
    "checkout_created",
    "succeeded",
    "failed",
    "expired",
    "cancelled",
  ] as const

export type BalanceRepaymentStatus =
  (typeof BALANCE_REPAYMENT_STATUSES)[number]

export interface IBalanceRepayment {
  promoterId:
    Types.ObjectId

  currency:
    CommerceCurrency

  amount: number

  status:
    BalanceRepaymentStatus

  stripeCheckoutSessionId:
    | string
    | null

  stripePaymentIntentId:
    | string
    | null

  stripeChargeId:
    | string
    | null

  stripeBalanceTransactionId:
    | string
    | null

  stripeFee:
    | number
    | null

  failureReason:
    | string
    | null

  paidAt:
    | Date
    | null

  expiresAt:
    | Date
    | null

  createdAt: Date
  updatedAt: Date
}

const BalanceRepaymentSchema =
  new Schema<IBalanceRepayment>(
    {
      promoterId: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      currency: {
        type: String,
        enum:
          COMMERCE_CURRENCIES,
        required: true,
      },

      amount: {
        type: Number,
        required: true,
        min: 1,
      },

      status: {
        type: String,
        enum:
          BALANCE_REPAYMENT_STATUSES,
        required: true,
        default: "pending",
        index: true,
      },

      stripeCheckoutSessionId: {
        type: String,
        default: null,
      },

      stripePaymentIntentId: {
        type: String,
        default: null,
      },

      stripeChargeId: {
        type: String,
        default: null,
      },

      stripeBalanceTransactionId: {
        type: String,
        default: null,
      },

      stripeFee: {
        type: Number,
        default: null,
        min: 0,
      },

      failureReason: {
        type: String,
        default: null,
      },

      paidAt: {
        type: Date,
        default: null,
      },

      expiresAt: {
        type: Date,
        default: null,
        index: true,
      },
    },

    {
      timestamps: true,
      versionKey: false,
    },
  )

BalanceRepaymentSchema.index({
  promoterId: 1,
  currency: 1,
  status: 1,
  createdAt: -1,
})

BalanceRepaymentSchema.index(
  {
    stripeCheckoutSessionId:
      1,
  },
  {
    unique: true,

    partialFilterExpression: {
      stripeCheckoutSessionId: {
        $type: "string",
      },
    },
  },
)

BalanceRepaymentSchema.index(
  {
    stripePaymentIntentId:
      1,
  },
  {
    unique: true,

    partialFilterExpression: {
      stripePaymentIntentId: {
        $type: "string",
      },
    },
  },
)

const BalanceRepayment =
  (models.BalanceRepayment as
    | Model<IBalanceRepayment>
    | undefined) ??
  model<IBalanceRepayment>(
    "BalanceRepayment",
    BalanceRepaymentSchema,
  )

export default BalanceRepayment