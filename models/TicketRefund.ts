// models/TicketRefund.ts

import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

import {
  COMMERCE_CURRENCIES,
  REFUND_STATUSES,
  type CommerceCurrency,
  type RefundStatus,
} from "@/types/commerce"

export interface ITicketRefund {
  orderId: Types.ObjectId
  paymentId: Types.ObjectId
  customerId: Types.ObjectId
  promoterId: Types.ObjectId
  eventId: Types.ObjectId

  ticketIds:
  Types.ObjectId[]

  currency: CommerceCurrency

  ticketSubtotal: number
  taxAmount: number
  amount: number

  commissionRefund: number

  includeServiceFee:
  boolean

  serviceFeeAmount:
  number

  // The part of `amount` that goes back as TockCredit, for an order paid
  // partly or fully with credit; the card gets amount minus this.
  creditAmount: number

  status: RefundStatus

  reason:
  | string
  | null

  reviewedBy:
  | Types.ObjectId
  | null

  reviewedAt:
  | Date
  | null

  approvedAt:
  | Date
  | null

  rejectedAt:
  | Date
  | null

  reviewNote:
  | string
  | null

  stripeRefundId:
  | string
  | null

  stripePaymentIntentId:
  string

  idempotencyKey: string

  failureReason:
  | string
  | null

  requiresRecovery:
  boolean

  requestedAt: Date

  completedAt:
  | Date
  | null

  failedAt:
  | Date
  | null

  createdAt: Date
  updatedAt: Date
}

const TicketRefundSchema =
  new Schema<ITicketRefund>(
    {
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

      ticketIds: {
        type: [
          {
            type:
              Schema.Types.ObjectId,
            ref: "Ticket",
          },
        ],
        required: true,
      },

      currency: {
        type: String,
        enum:
          COMMERCE_CURRENCIES,
        required: true,
      },

      ticketSubtotal: {
        type: Number,
        required: true,
        min: 0,
      },

      taxAmount: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },

      amount: {
        type: Number,
        required: true,
        min: 1,
      },

      includeServiceFee: {
        type: Boolean,
        required: true,
        default: true,
      },

      serviceFeeAmount: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },

      creditAmount: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },

      commissionRefund: {
        type: Number,
        required: true,
        min: 0,
      },

      status: {
        type: String,
        enum:
          REFUND_STATUSES,
        required: true,
        default: "requested",
        index: true,
      },

      reason: {
        type: String,
        default: null,
        trim: true,
        maxlength: 1000,
      },

      reviewedBy: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      reviewedAt: {
        type: Date,
        default: null,
      },

      approvedAt: {
        type: Date,
        default: null,
      },

      rejectedAt: {
        type: Date,
        default: null,
      },

      reviewNote: {
        type: String,
        default: null,
        trim: true,
        maxlength: 2000,
      },

      stripeRefundId: {
        type: String,
        default: null,
      },

      stripePaymentIntentId: {
        type: String,
        required: true,
      },

      idempotencyKey: {
        type: String,
        required: true,
        unique: true,
      },

      failureReason: {
        type: String,
        default: null,
      },

      requiresRecovery: {
        type: Boolean,
        required: true,
        default: false,
      },

      requestedAt: {
        type: Date,
        required: true,
        default: Date.now,
      },

      completedAt: {
        type: Date,
        default: null,
      },

      failedAt: {
        type: Date,
        default: null,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  )

TicketRefundSchema.index(
  {
    stripeRefundId: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      stripeRefundId: {
        $type: "string",
      },
    },
  },
)

const TicketRefund =
  (models.TicketRefund as
    | Model<ITicketRefund>
    | undefined) ??
  model<ITicketRefund>(
    "TicketRefund",
    TicketRefundSchema,
  )

export default TicketRefund