// models/InventoryReservation.ts

import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

import {
  COMMERCE_CURRENCIES,
  RESERVATION_STATUSES,
  type CommerceCurrency,
  type ReservationStatus,
} from "@/types/commerce"

export interface IInventoryReservation {
  customerId: Types.ObjectId
  promoterId: Types.ObjectId
  eventId: Types.ObjectId
  ticketTierId: Types.ObjectId

  orderId:
  | Types.ObjectId
  | null

  quantity: number

  unitPrice: number
  originalUnitPrice: number
  currency: CommerceCurrency
  priceVersion: number
  platformCommissionRateBps:
  number

  status: ReservationStatus

  idempotencyKey: string

  expiresAt: Date

  convertedAt:
  | Date
  | null

  releasedAt:
  | Date
  | null

  createdAt: Date
  updatedAt: Date
}

const InventoryReservationSchema =
  new Schema<IInventoryReservation>(
    {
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

      ticketTierId: {
        type:
          Schema.Types.ObjectId,
        ref: "TicketTier",
        required: true,
        index: true,
      },

      orderId: {
        type:
          Schema.Types.ObjectId,
        ref: "Order",
        default: null,
      },

      quantity: {
        type: Number,
        required: true,
        min: 1,
        max: 20,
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

      currency: {
        type: String,
        enum:
          COMMERCE_CURRENCIES,
        required: true,
      },

      priceVersion: {
        type: Number,
        required: true,
        min: 0,
      },
      platformCommissionRateBps: {
        type: Number,
        required: true,
        default: 1800,
        min: 0,
        max: 10000,
      },

      status: {
        type: String,
        enum:
          RESERVATION_STATUSES,
        required: true,
        default: "active",
        index: true,
      },

      idempotencyKey: {
        type: String,
        required: true,
        trim: true,
      },

      expiresAt: {
        type: Date,
        required: true,
        index: true,
      },

      convertedAt: {
        type: Date,
        default: null,
      },

      releasedAt: {
        type: Date,
        default: null,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  )

InventoryReservationSchema.index(
  {
    customerId: 1,
    idempotencyKey: 1,
  },
  {
    unique: true,
  },
)

InventoryReservationSchema.index({
  status: 1,
  expiresAt: 1,
})

InventoryReservationSchema.index({
  customerId: 1,
  eventId: 1,
  status: 1,
})

const InventoryReservation =
  (models.InventoryReservation as
    | Model<IInventoryReservation>
    | undefined) ??
  model<IInventoryReservation>(
    "InventoryReservation",
    InventoryReservationSchema,
  )

export default InventoryReservation