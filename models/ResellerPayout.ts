import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

import {
  COMMERCE_CURRENCIES,
  RESELLER_PAYOUT_STATUSES,
  type CommerceCurrency,
  type ResellerPayoutStatus,
} from "@/types/commerce"

export interface IResellerPayout {
  resaleOrderId:
    Types.ObjectId

  listingId:
    Types.ObjectId

  sourceTicketId:
    Types.ObjectId

  replacementTicketId:
    Types.ObjectId

  sellerId:
    Types.ObjectId

  buyerId:
    Types.ObjectId

  promoterId:
    Types.ObjectId

  eventId:
    Types.ObjectId

  currency:
    CommerceCurrency

  resalePrice: number

  resaleCommission: number

  processingFee: number

  amount: number

  sellerPaymentIntentId:
    string

  resalePaymentIntentId:
    string

  stripeRefundId:
    | string
    | null

  status:
    ResellerPayoutStatus

  idempotencyKey: string

  eligibleAt: Date

  processingStartedAt:
    | Date
    | null

  paidAt:
    | Date
    | null

  cancelledAt:
    | Date
    | null

  failedAt:
    | Date
    | null

  failureReason:
    | string
    | null

  // Failed Stripe refund attempts; the hourly job stops retrying at
  // RESELLER_PAYOUT_MAX_ATTEMPTS (lib/commerce/resellerPayoutRetry.ts).
  failureCount: number

  createdAt: Date
  updatedAt: Date
}

const ResellerPayoutSchema =
  new Schema<IResellerPayout>(
    {
      resaleOrderId: {
        type:
          Schema.Types.ObjectId,
        ref:
          "ResaleOrder",
        required:
          true,
        unique:
          true,
      },

      listingId: {
        type:
          Schema.Types.ObjectId,
        ref:
          "ResaleListing",
        required:
          true,
        index:
          true,
      },

      sourceTicketId: {
        type:
          Schema.Types.ObjectId,
        ref:
          "Ticket",
        required:
          true,
      },

      replacementTicketId: {
        type:
          Schema.Types.ObjectId,
        ref:
          "Ticket",
        required:
          true,
      },

      sellerId: {
        type:
          Schema.Types.ObjectId,
        ref:
          "User",
        required:
          true,
        index:
          true,
      },

      buyerId: {
        type:
          Schema.Types.ObjectId,
        ref:
          "User",
        required:
          true,
      },

      promoterId: {
        type:
          Schema.Types.ObjectId,
        ref:
          "User",
        required:
          true,
        index:
          true,
      },

      eventId: {
        type:
          Schema.Types.ObjectId,
        ref:
          "Event",
        required:
          true,
        index:
          true,
      },

      currency: {
        type:
          String,
        enum:
          COMMERCE_CURRENCIES,
        required:
          true,
      },

      resalePrice: {
        type:
          Number,
        required:
          true,
        min:
          1,
      },

      resaleCommission: {
        type:
          Number,
        required:
          true,
        min:
          0,
      },

      processingFee: {
        type:
          Number,
        required:
          true,
        min:
          0,
      },

      amount: {
        type:
          Number,
        required:
          true,
        min:
          1,
      },

      sellerPaymentIntentId: {
        type:
          String,
        required:
          true,
        trim:
          true,
      },

      resalePaymentIntentId: {
        type:
          String,
        required:
          true,
        trim:
          true,
      },

      stripeRefundId: {
        type:
          String,
        default:
          null,
      },

      status: {
        type:
          String,
        enum:
          RESELLER_PAYOUT_STATUSES,
        required:
          true,
        default:
          "pending",
        index:
          true,
      },

      idempotencyKey: {
        type:
          String,
        required:
          true,
        unique:
          true,
        trim:
          true,
      },

      eligibleAt: {
        type:
          Date,
        required:
          true,
        index:
          true,
      },

      processingStartedAt: {
        type:
          Date,
        default:
          null,
      },

      paidAt: {
        type:
          Date,
        default:
          null,
      },

      cancelledAt: {
        type:
          Date,
        default:
          null,
      },

      failedAt: {
        type:
          Date,
        default:
          null,
      },

      failureReason: {
        type:
          String,
        default:
          null,
        trim:
          true,
      },

      failureCount: {
        type:
          Number,
        default:
          0,
        min:
          0,
      },
    },
    {
      timestamps:
        true,
      versionKey:
        false,
    },
  )

ResellerPayoutSchema.index({
  sellerId:
    1,
  currency:
    1,
  status:
    1,
  eligibleAt:
    1,
})

ResellerPayoutSchema.index({
  eventId:
    1,
  status:
    1,
  eligibleAt:
    1,
})

ResellerPayoutSchema.index(
  {
    stripeRefundId:
      1,
  },
  {
    unique:
      true,

    partialFilterExpression: {
      stripeRefundId: {
        $type:
          "string",
      },
    },
  },
)

const ResellerPayout =
  (models.ResellerPayout as
    | Model<IResellerPayout>
    | undefined) ??
  model<IResellerPayout>(
    "ResellerPayout",
    ResellerPayoutSchema,
  )

export default ResellerPayout