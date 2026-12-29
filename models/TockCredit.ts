// models/TockCredit.ts
//
// TockCredit earned through the price-drop guarantee: one entry each time
// the price of a ticket a customer bought drops (lib/pricing/
// priceDropGuarantee.ts). The entry records the price the ticket is now
// covered down to, so running the same drop twice never pays twice.
// A balance only counts entries whose ticket is still valid: a refunded or
// cancelled ticket takes its credit back with it.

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

export const TOCK_CREDIT_REASONS = [
  "price_drop",
] as const

export type TockCreditReason =
  (typeof TOCK_CREDIT_REASONS)[number]

export interface ITockCredit {
  userId: Types.ObjectId
  ticketId: Types.ObjectId
  orderId: Types.ObjectId
  eventId: Types.ObjectId
  ticketTierId: Types.ObjectId
  currency: CommerceCurrency
  // Smallest currency unit, like every price in the database.
  amount: number
  reason: TockCreditReason
  // The ticket type's price after the drop: the ticket is now covered down
  // to this price.
  coveredDownTo: number
  // When the "your credit expires soon" reminder went out (30 days before).
  expiryReminderSentAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const TockCreditSchema =
  new Schema<ITockCredit>(
    {
      userId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      ticketId: {
        type: Schema.Types.ObjectId,
        ref: "Ticket",
        required: true,
      },

      orderId: {
        type: Schema.Types.ObjectId,
        ref: "Order",
        required: true,
      },

      eventId: {
        type: Schema.Types.ObjectId,
        ref: "Event",
        required: true,
      },

      ticketTierId: {
        type: Schema.Types.ObjectId,
        ref: "TicketTier",
        required: true,
        index: true,
      },

      currency: {
        type: String,
        enum: COMMERCE_CURRENCIES,
        required: true,
      },

      amount: {
        type: Number,
        required: true,
        min: 1,
      },

      reason: {
        type: String,
        enum: TOCK_CREDIT_REASONS,
        required: true,
        default: "price_drop",
      },

      coveredDownTo: {
        type: Number,
        required: true,
        min: 0,
      },

      expiryReminderSentAt: {
        type: Date,
        default: null,
      },
    },
    {
      timestamps: true,
    },
  )

// One entry per ticket per price: a repeated run of the same drop is
// refused by the database instead of paying twice.
TockCreditSchema.index(
  {
    ticketId: 1,
    coveredDownTo: 1,
  },
  {
    unique: true,
  },
)

const TockCredit =
  (models.TockCredit as Model<ITockCredit>) ||
  model<ITockCredit>(
    "TockCredit",
    TockCreditSchema,
  )

export default TockCredit
