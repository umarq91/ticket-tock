// models/Payment.ts

import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

import {
  COMMERCE_CURRENCIES,
  PAYMENT_STATUSES,
  type CommerceCurrency,
  type PaymentStatus,
} from "@/types/commerce"

export interface IPayment {
  orderId: Types.ObjectId
  customerId: Types.ObjectId
  promoterId: Types.ObjectId

  currency: CommerceCurrency

  amountRequested: number
  amountCaptured: number
  amountRefunded: number
  amountDisputed: number

  stripeFee:
  | number
  | null

  stripeNet:
  | number
  | null

  status: PaymentStatus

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

  stripeReceiptUrl:
  | string
  | null

  failureCode:
  | string
  | null

  failureMessage:
  | string
  | null

  capturedAt:
  | Date
  | null

  stripeInvoiceId:
  | string
  | null

  createdAt: Date
  updatedAt: Date
}

const PaymentSchema =
  new Schema<IPayment>(
    {
      orderId: {
        type:
          Schema.Types.ObjectId,
        ref: "Order",
        required: true,
        unique: true,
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

      currency: {
        type: String,
        enum:
          COMMERCE_CURRENCIES,
        required: true,
      },

      amountRequested: {
        type: Number,
        required: true,
        min: 0,
      },

      amountCaptured: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },

      amountRefunded: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },

      amountDisputed: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },

      stripeFee: {
        type: Number,
        default: null,
        min: 0,
      },

      stripeNet: {
        type: Number,
        default: null,
      },

      status: {
        type: String,
        enum:
          PAYMENT_STATUSES,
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

      stripeReceiptUrl: {
        type: String,
        default: null,
      },

      failureCode: {
        type: String,
        default: null,
      },

      failureMessage: {
        type: String,
        default: null,
      },

      capturedAt: {
        type: Date,
        default: null,
      },

      stripeInvoiceId: {
        type: String,
        default: null,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  )

for (
  const field of [
    "stripeCheckoutSessionId",
    "stripePaymentIntentId",
    "stripeChargeId",
  ] as const
) {
  PaymentSchema.index(
    {
      [field]: 1,
    },
    {
      unique: true,
      partialFilterExpression: {
        [field]: {
          $type: "string",
        },
      },
    },
  )
}

const Payment =
  (models.Payment as
    | Model<IPayment>
    | undefined) ??
  model<IPayment>(
    "Payment",
    PaymentSchema,
  )

export default Payment