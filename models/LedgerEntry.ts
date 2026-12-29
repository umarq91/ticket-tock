// models/LedgerEntry.ts

import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

import {
  COMMERCE_CURRENCIES,
  LEDGER_ENTRY_STATUSES,
  LEDGER_ENTRY_TYPES,
  type CommerceCurrency,
  type LedgerEntryStatus,
  type LedgerEntryType,
} from "@/types/commerce"

export interface ILedgerEntry {
  promoterId: Types.ObjectId

  orderId:
    | Types.ObjectId
    | null

  paymentId:
    | Types.ObjectId
    | null

  settlementId:
    | Types.ObjectId
    | null

  eventId:
    | Types.ObjectId
    | null

  type: LedgerEntryType

  amount: number

  currency: CommerceCurrency
  status: LedgerEntryStatus

  descriptionCode: string

  idempotencyKey: string

  availableAt:
    | Date
    | null

  heldUntil:
    | Date
    | null

  settledAt:
    | Date
    | null

  reversedEntryId:
    | Types.ObjectId
    | null

  stripeObjectId:
    | string
    | null

  metadata:
    Record<
      string,
      string | number | boolean | null
    >

  createdAt: Date
  updatedAt: Date
}

const LedgerEntrySchema =
  new Schema<ILedgerEntry>(
    {
      promoterId: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      orderId: {
        type:
          Schema.Types.ObjectId,
        ref: "Order",
        default: null,
        index: true,
      },

      paymentId: {
        type:
          Schema.Types.ObjectId,
        ref: "Payment",
        default: null,
      },

      settlementId: {
        type:
          Schema.Types.ObjectId,
        ref: "Settlement",
        default: null,
        index: true,
      },

      eventId: {
        type:
          Schema.Types.ObjectId,
        ref: "Event",
        default: null,
        index: true,
      },

      type: {
        type: String,
        enum:
          LEDGER_ENTRY_TYPES,
        required: true,
        index: true,
      },

      amount: {
        type: Number,
        required: true,
      },

      currency: {
        type: String,
        enum:
          COMMERCE_CURRENCIES,
        required: true,
      },

      status: {
        type: String,
        enum:
          LEDGER_ENTRY_STATUSES,
        required: true,
        default: "pending",
        index: true,
      },

      descriptionCode: {
        type: String,
        required: true,
        trim: true,
      },

      idempotencyKey: {
        type: String,
        required: true,
        unique: true,
        trim: true,
      },

      availableAt: {
        type: Date,
        default: null,
        index: true,
      },

      heldUntil: {
        type: Date,
        default: null,
      },

      settledAt: {
        type: Date,
        default: null,
      },

      reversedEntryId: {
        type:
          Schema.Types.ObjectId,
        ref: "LedgerEntry",
        default: null,
      },

      stripeObjectId: {
        type: String,
        default: null,
      },

      metadata: {
        type: Schema.Types.Mixed,
        default: {},
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  )

LedgerEntrySchema.index({
  promoterId: 1,
  currency: 1,
  status: 1,
  availableAt: 1,
})

LedgerEntrySchema.index({
  eventId: 1,
  type: 1,
  createdAt: -1,
})

const LedgerEntry =
  (models.LedgerEntry as
    | Model<ILedgerEntry>
    | undefined) ??
  model<ILedgerEntry>(
    "LedgerEntry",
    LedgerEntrySchema,
  )

export default LedgerEntry