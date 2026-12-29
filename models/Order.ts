// models/Order.ts

import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

import {
  COMMERCE_CURRENCIES,
  ORDER_STATUSES,
  type CommerceCurrency,
  type OrderStatus,
} from "@/types/commerce"

export interface IOrderItem {
  reservationId: Types.ObjectId
  ticketTierId: Types.ObjectId

  tierName: {
    es: string
    en:
    | string
    | null
  }

  quantity: number

  unitPrice: number
  originalUnitPrice: number

  subtotal: number

  customerServiceFeeRateBps:
  number

  customerServiceFee:
  number

  platformCommissionRateBps:
  number
  platformCommission: number
  estimatedProcessingFee: number
  estimatedProviderNet: number
}

export interface IOrder {
  orderNumber: string

  customerId: Types.ObjectId
  promoterId: Types.ObjectId
  eventId: Types.ObjectId

  items: IOrderItem[]

  currency: CommerceCurrency

  subtotal: number

  customerServiceFeeRateBps:
  number

  customerServiceFee:
  number

  discountTotal: number
  taxTotal: number
  total: number

  platformCommission: number

  processingFee:
  | number
  | null

  providerNet:
  | number
  | null

  refundedAmount: number
  disputedAmount: number

  // TockCredit used on this order (smallest currency unit): the card is
  // charged total minus this. The promoter is still paid on the full price.
  tockCreditApplied: number

  status: OrderStatus

  stripeCheckoutSessionId:
  | string
  | null

  stripePaymentIntentId:
  | string
  | null

  stripeChargeId:
  | string
  | null

  customerEmail: string

  expiresAt: Date

  paidAt:
  | Date
  | null

  cancelledAt:
  | Date
  | null

  refundedAt:
  | Date
  | null

  createdAt: Date
  updatedAt: Date
}

const OrderItemSchema =
  new Schema<IOrderItem>(
    {
      reservationId: {
        type:
          Schema.Types.ObjectId,
        ref:
          "InventoryReservation",
        required: true,
      },

      ticketTierId: {
        type:
          Schema.Types.ObjectId,
        ref: "TicketTier",
        required: true,
      },

      tierName: {
        es: {
          type: String,
          required: true,
          trim: true,
        },

        en: {
          type: String,
          default: null,
          trim: true,
        },
      },

      quantity: {
        type: Number,
        required: true,
        min: 1,
      },

      unitPrice: {
        type: Number,
        required: true,
        min: 0,
      },

      originalUnitPrice: {
        type: Number,
        required: true,
        min: 0,
      },

      subtotal: {
        type: Number,
        required: true,
        min: 0,
      },

      customerServiceFeeRateBps: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
        max: 10000,

        validate: {
          validator(
            value: number,
          ) {
            return Number.isInteger(
              value,
            )
          },

          message:
            "Customer service fee rate must be a whole number of basis points.",
        },
      },

      customerServiceFee: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },

      platformCommissionRateBps: {
        type: Number,
        required: true,
        default: 1800,
        min: 0,
        max: 10000,
      },

      platformCommission: {
        type: Number,
        required: true,
        min: 0,
      },

      estimatedProcessingFee: {
        type: Number,
        required: true,
        min: 0,
      },

      estimatedProviderNet: {
        type: Number,
        required: true,
      },
    },
    {
      _id: false,
    },
  )

const OrderSchema =
  new Schema<IOrder>(
    {
      orderNumber: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        uppercase: true,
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

      items: {
        type: [
          OrderItemSchema,
        ],
        required: true,
        validate: {
          validator(
            items: IOrderItem[],
          ) {
            return (
              items.length > 0
            )
          },
          message:
            "An order requires at least one item.",
        },
      },

      currency: {
        type: String,
        enum:
          COMMERCE_CURRENCIES,
        required: true,
      },

      subtotal: {
        type: Number,
        required: true,
        min: 0,
      },

      customerServiceFeeRateBps: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
        max: 10000,

        validate: {
          validator(
            value: number,
          ) {
            return Number.isInteger(
              value,
            )
          },

          message:
            "Customer service fee rate must be a whole number of basis points.",
        },
      },

      customerServiceFee: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },

      discountTotal: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },

      taxTotal: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },

      total: {
        type: Number,
        required: true,
        min: 0,
      },

      platformCommission: {
        type: Number,
        required: true,
        min: 0,
      },

      processingFee: {
        type: Number,
        default: null,
        min: 0,
      },

      providerNet: {
        type: Number,
        default: null,
      },

      refundedAmount: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },

      tockCreditApplied: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },

      disputedAmount: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },

      status: {
        type: String,
        enum:
          ORDER_STATUSES,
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

      customerEmail: {
        type: String,
        required: true,
        lowercase: true,
        trim: true,
      },

      expiresAt: {
        type: Date,
        required: true,
        index: true,
      },

      paidAt: {
        type: Date,
        default: null,
      },

      cancelledAt: {
        type: Date,
        default: null,
      },

      refundedAt: {
        type: Date,
        default: null,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  )

OrderSchema.index({
  customerId: 1,
  createdAt: -1,
})

OrderSchema.index({
  promoterId: 1,
  status: 1,
  createdAt: -1,
})

OrderSchema.index(
  {
    stripeCheckoutSessionId: 1,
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

OrderSchema.index(
  {
    stripePaymentIntentId: 1,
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

OrderSchema.index(
  {
    stripeChargeId: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      stripeChargeId: {
        $type: "string",
      },
    },
  },
)

const Order =
  (models.Order as
    | Model<IOrder>
    | undefined) ??
  model<IOrder>(
    "Order",
    OrderSchema,
  )

export default Order