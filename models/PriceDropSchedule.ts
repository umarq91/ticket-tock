// models/PriceDropSchedule.ts

import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
  type Types,
} from "mongoose"

import {
  PRICE_DROP_SCHEDULE_SCOPES,
  PRICE_DROP_SCHEDULE_STATUSES,
  PRICE_DROP_STRATEGIES,
  PRICE_DROP_TRIGGERS,
  PRICE_DROP_TYPES,
} from "@/types/price-drop"

const PriceDropHistorySchema =
  new Schema(
    {
      previousPrice: {
        type: Number,
        required: true,
        min: 0,
      },

      newPrice: {
        type: Number,
        required: true,
        min: 0,
      },

      reason: {
        type: String,
        enum: [
          "time",
          "inventory",
          "manual",
        ],
        required: true,
      },

      appliedAt: {
        type: Date,
        required: true,
        default: Date.now,
      },
    },
    {
      _id: false,
    },
  )

function isTicketTierSchedule(
  this: {
    scope?: string | null
  },
) {
  return (
    !this.scope ||
    this.scope === "ticket_tier"
  )
}

const PriceDropScheduleSchema =
  new Schema(
    {
      // What this schedule lowers (types/price-drop.ts). Missing on
      // schedules saved before TockTrade used them: a ticket type.
      scope: {
        type: String,
        enum:
          PRICE_DROP_SCHEDULE_SCOPES,
        default: "ticket_tier",
      },

      // Set for ticket types and TicketTock resale listings; tickets from
      // other apps have no TicketTock event.
      eventId: {
        type: Schema.Types.ObjectId,
        ref: "Event",
        required: isTicketTierSchedule,
        index: true,
      },

      // One schedule per ticket type (partial unique index below).
      ticketTierId: {
        type: Schema.Types.ObjectId,
        ref: "TicketTier",
        required: isTicketTierSchedule,
        index: true,
      },

      promoterId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: isTicketTierSchedule,
        index: true,
      },

      // TockTrade: the listing it lowers and who is selling.
      resaleListingId: {
        type: Schema.Types.ObjectId,
        ref: "ResaleListing",
        default: null,
      },

      externalResaleListingId: {
        type: Schema.Types.ObjectId,
        ref: "ExternalResaleListing",
        default: null,
      },

      sellerId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      status: {
        type: String,
        enum:
          PRICE_DROP_SCHEDULE_STATUSES,
        default: "draft",
        required: true,
        index: true,
      },

      strategy: {
        type: String,
        enum:
          PRICE_DROP_STRATEGIES,
        required: true,
      },

      trigger: {
        type: String,
        enum: PRICE_DROP_TRIGGERS,
        default: "time",
        required: true,
      },

      dropType: {
        type: String,
        enum: PRICE_DROP_TYPES,
        required: true,
      },

      dropValue: {
        type: Number,
        required: true,
        min: 0,
      },

      intervalMinutes: {
        type: Number,
        min: 1,
      },

      inventoryStep: {
        type: Number,
        min: 1,
      },

      startAt: {
        type: Date,
        required: true,
      },

      endAt: {
        type: Date,
        required: true,
      },

      nextDropAt: {
        type: Date,
        index: true,
      },

      lastDropAt: {
        type: Date,
      },

      lastInventoryThreshold: {
        type: Number,
        min: 0,
      },

      totalDropsApplied: {
        type: Number,
        default: 0,
        min: 0,
      },

      maximumDrops: {
        type: Number,
        min: 1,
      },

      history: {
        type: [
          PriceDropHistorySchema,
        ],
        default: [],
      },
    },
    {
      timestamps: true,
      optimisticConcurrency: true,
    },
  )

PriceDropScheduleSchema.index({
  status: 1,
  nextDropAt: 1,
})

// One schedule per ticket type. Partial, so the many TockTrade schedules
// (no ticket type of their own) don't collide. Replaces the old plain
// unique index on ticketTierId (lib/pricing/ensurePriceDropScheduleIndexes.ts).
export const TICKET_TIER_SCHEDULE_INDEX_NAME =
  "ticketTierId_ticket_tier_unique"

PriceDropScheduleSchema.index(
  {
    ticketTierId: 1,
  },
  {
    name:
      TICKET_TIER_SCHEDULE_INDEX_NAME,
    unique: true,
    partialFilterExpression: {
      scope: "ticket_tier",
    },
  },
)

PriceDropScheduleSchema.index(
  {
    resaleListingId: 1,
  },
  {
    partialFilterExpression: {
      scope: "resale_listing",
    },
  },
)

PriceDropScheduleSchema.index(
  {
    externalResaleListingId: 1,
  },
  {
    partialFilterExpression: {
      scope: "external_resale_listing",
    },
  },
)

PriceDropScheduleSchema.index({
  eventId: 1,
  status: 1,
})

PriceDropScheduleSchema.pre(
  "validate",
  function () {
    if (
      this.endAt <= this.startAt
    ) {
      this.invalidate(
        "endAt",
        "The pricing schedule must end after it begins.",
      )
    }

    if (
      (
        this.trigger === "time" ||
        this.trigger ===
        "time_or_inventory"
      ) &&
      !this.intervalMinutes
    ) {
      this.invalidate(
        "intervalMinutes",
        "A time-based schedule requires an interval.",
      )
    }

    if (
      (
        this.trigger ===
        "inventory" ||
        this.trigger ===
        "time_or_inventory"
      ) &&
      !this.inventoryStep
    ) {
      this.invalidate(
        "inventoryStep",
        "An inventory-based schedule requires an inventory step.",
      )
    }

    if (
      this.dropType ===
      "percentage" &&
      this.dropValue > 100
    ) {
      this.invalidate(
        "dropValue",
        "A percentage reduction cannot exceed 100%.",
      )
    }
  },
)

// eventId, ticketTierId and promoterId are typed as always present: every
// query that reads them selects by event, ticket type or promoter, which
// only ticket-type schedules have. TockTrade schedules (scope
// resale_listing / external_resale_listing) leave them unset and are only
// reached through their listing (lib/pricing/resalePriceDrops.ts).
export type PriceDropScheduleDocument =
  Omit<
    InferSchemaType<
      typeof PriceDropScheduleSchema
    >,
    | "eventId"
    | "ticketTierId"
    | "promoterId"
  > & {
    eventId: Types.ObjectId
    ticketTierId: Types.ObjectId
    promoterId: Types.ObjectId
  }

const PriceDropSchedule =
  (models.PriceDropSchedule as Model<PriceDropScheduleDocument>) ||
  model<PriceDropScheduleDocument>(
    "PriceDropSchedule",
    PriceDropScheduleSchema,
  )

export default PriceDropSchedule