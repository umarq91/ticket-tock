// models/TicketTier.ts

import { LEGACY_SPANISH_LOCALE } from "@/i18n/config"
import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose"

import {
  SUPPORTED_CURRENCIES,
  TICKET_TIER_STATUSES,
} from "@/types/ticket-tier"

const LocalizedTicketTierTextSchema =
  new Schema(
    {
      name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 120,
      },

      description: {
        type: String,
        trim: true,
        maxlength: 600,
        default: "",
      },
    },
    {
      _id: false,
    },
  )

const TicketTierSchema =
  new Schema(
    {
      eventId: {
        type: Schema.Types.ObjectId,
        ref: "Event",
        required: true,
        index: true,
      },

      promoterId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      content: {
        es: {
          type:
            LocalizedTicketTierTextSchema,
          required: false,
        },

        en: {
          type:
            LocalizedTicketTierTextSchema,
          required: false,
        },

        pt: {
          type:
            LocalizedTicketTierTextSchema,
          required: false,
        },
      },

      sourceLocale: {
        type: String,

        enum: [
          "es-MX",
          "en",
          "pt-BR",
          // Records saved before Mexico.
          LEGACY_SPANISH_LOCALE,
        ],

        required: true,
        default: "es-MX",
      },

      translationStatus: {
        type: String,

        enum: [
          "pending",
          "complete",
          "failed",
        ],

        required: true,
        default: "pending",
      },

      currency: {
        type: String,
        enum: SUPPORTED_CURRENCIES,
        default: "MXN",
        required: true,
      },

      originalPrice: {
        type: Number,
        required: true,
        min: 0,
      },

      currentPrice: {
        type: Number,
        required: true,
        min: 0,
      },

      minimumPrice: {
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

      totalQuantity: {
        type: Number,
        required: true,
        min: 1,
      },

      soldQuantity: {
        type: Number,
        default: 0,
        min: 0,
      },

      reservedQuantity: {
        type: Number,
        default: 0,
        min: 0,
      },

      minimumPurchase: {
        type: Number,
        default: 1,
        min: 1,
      },

      maximumPurchase: {
        type: Number,
        default: 10,
        min: 1,
      },

      salesStartAt: {
        type: Date,
      },

      salesEndAt: {
        type: Date,
      },

      status: {
        type: String,
        enum: TICKET_TIER_STATUSES,
        default: "draft",
        required: true,
        index: true,
      },

      displayOrder: {
        type: Number,
        default: 0,
        min: 0,
      },

      pricingScheduleId: {
        type: Schema.Types.ObjectId,
        ref: "PriceDropSchedule",
        default: null,
      },

      version: {
        type: Number,
        default: 0,
        min: 0,
      },
    },
    {
      timestamps: true,
      optimisticConcurrency: true,
    },
  )

TicketTierSchema.index({
  eventId: 1,
  status: 1,
  displayOrder: 1,
})

TicketTierSchema.index({
  promoterId: 1,
  createdAt: -1,
})

TicketTierSchema.pre(
  "validate",
  function () {

    const sourceContent =
      this.sourceLocale === "en"
        ? this.content?.en
        : this.sourceLocale ===
          "pt-BR"
          ? this.content?.pt
          : this.content?.es

    if (!sourceContent) {
      this.invalidate(
        "content",
        "Ticket content is required in the source language.",
      )
    }

    if (
      this.minimumPrice >
      this.originalPrice
    ) {
      this.invalidate(
        "minimumPrice",
        "Minimum price cannot exceed the original price.",
      )
    }

    if (
      this.currentPrice >
      this.originalPrice
    ) {
      this.invalidate(
        "currentPrice",
        "Current price cannot exceed the original price.",
      )
    }

    if (
      this.currentPrice <
      this.minimumPrice
    ) {
      this.invalidate(
        "currentPrice",
        "Current price cannot be lower than the minimum price.",
      )
    }

    if (
      this.soldQuantity +
      this.reservedQuantity >
      this.totalQuantity
    ) {
      this.invalidate(
        "reservedQuantity",
        "Sold and reserved quantities cannot exceed the total quantity.",
      )
    }

    if (
      this.maximumPurchase <
      this.minimumPurchase
    ) {
      this.invalidate(
        "maximumPurchase",
        "Maximum purchase must be greater than or equal to the minimum purchase.",
      )
    }

    if (
      this.salesStartAt &&
      this.salesEndAt &&
      this.salesEndAt <=
      this.salesStartAt
    ) {
      this.invalidate(
        "salesEndAt",
        "Sales must end after they begin.",
      )
    }
  },
)

TicketTierSchema.virtual(
  "availableQuantity",
).get(function () {
  return Math.max(
    0,
    this.totalQuantity -
    this.soldQuantity -
    this.reservedQuantity,
  )
})

TicketTierSchema.set(
  "toJSON",
  {
    virtuals: true,
  },
)

export type TicketTierDocument =
  InferSchemaType<
    typeof TicketTierSchema
  >

const TicketTier =
  (models.TicketTier as Model<TicketTierDocument>) ||
  model<TicketTierDocument>(
    "TicketTier",
    TicketTierSchema,
  )

export default TicketTier