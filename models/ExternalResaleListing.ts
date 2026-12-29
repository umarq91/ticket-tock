// models/ExternalResaleListing.ts

// A ticket bought on another platform (Ticketmaster, Puntoticket, ...) and
// offered on the TicketTock Market. TicketTock cannot cancel and reissue
// these, so only tickets that can be handed over without a working copy
// staying with the seller are accepted:
//
// - "platform_transfer": the platform moves the ticket to the buyer's
//   account (for example Ticketmaster "Transferir").
// - "bearer_qr": whoever holds the QR gets in. The seller uploads it, its
//   code is checked against every other listing, and the buyer receives it
//   after paying.
//
// Named, non-transferable tickets are refused at listing time.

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

import { TICKET_PRICING_OPTIONS, type TicketPricingOption } from "@/types/price-drop"
import { RESALE_CATEGORIES, type ResaleCategory } from "@/lib/commerce/resaleCategories"

export const EXTERNAL_TICKET_PLATFORMS = [
  "ticketmaster",
  "puntoticket",
  "passline",
  "ticketplus",
  "eventrid",
  "other",
] as const

export type ExternalTicketPlatform =
  (typeof EXTERNAL_TICKET_PLATFORMS)[number]

export const EXTERNAL_DELIVERY_METHODS = [
  "platform_transfer",
  "bearer_qr",
] as const

export type ExternalDeliveryMethod =
  (typeof EXTERNAL_DELIVERY_METHODS)[number]

export const EXTERNAL_LISTING_STATUSES = [
  "pending_review",
  "rejected",
  "active",
  "reserved",
  "sold",
  "cancelled",
  "removed",
] as const

export type ExternalListingStatus =
  (typeof EXTERNAL_LISTING_STATUSES)[number]

// The seller's start time compared with what we know about the event
// (lib/commerce/eventDateMatch.ts):
// - matched: a TicketTock event or other listings agree (within 1 hour)
// - no_reference: nothing to compare with
// - flagged: more than 1 hour off; payouts for this listing wait in
//   "delivered" until an admin checks (/dashboard/admin/tocktrade)
// - cleared: an admin checked it (kept the seller's time, or corrected it)
export const EXTERNAL_DATE_CHECK_STATUSES = [
  "matched",
  "no_reference",
  "flagged",
  "cleared",
] as const

export type ExternalDateCheckStatus =
  (typeof EXTERNAL_DATE_CHECK_STATUSES)[number]

// Statuses that keep a ticket's code "taken": a code that is listed,
// being bought or already sold can never be listed again.
const LEGACY_CLAIMING_STATUSES: ExternalListingStatus[] = [
  "active",
  "reserved",
  "sold",
]

export const EXTERNAL_LISTING_CLAIMING_STATUSES: ExternalListingStatus[] = [
  ...LEGACY_CLAIMING_STATUSES,
  "pending_review",
]

export const EXTERNAL_REVIEW_FINGERPRINT_INDEX = "external_ticket_fingerprint_with_review"

export interface IExternalResaleListing {
  sellerId: Types.ObjectId

  platform: ExternalTicketPlatform
  platformName: string | null

  deliveryMethod: ExternalDeliveryMethod

  event: {
    name: string
    category?: ResaleCategory
    venueName: string
    city: string
    countryCode: string
    startsAt: Date
    // Missing on older listings, from before Mexico (listingTimeZone).
    timeZone?: string | null
    // Required and recorded by admin at approval of resale-only listings.
    endsAt?: Date | null
  }

  verification: {
    status: "pending" | "approved" | "rejected"
    submittedAt: Date
    reviewedAt: Date | null
    reviewedBy: Types.ObjectId | null
    reason: string | null
    pricingStrategy: TicketPricingOption
    transferEligible?: boolean
    sellerOwnsTicket?: boolean
  } | null

  // Private review evidence, omitted from normal queries and responses.
  verificationEvidence: {
    ticketScreenshot: string
    purchaseEvidence: string
  } | null

  // Null on listings made before the date check existed.
  dateCheck: {
    status: ExternalDateCheckStatus
    referenceSource:
      | "tickettock_event"
      | "tocktrade_listings"
      | null
    referenceStartsAt: Date | null
    // The start time the seller typed, if an admin corrected it.
    sellerStartsAt: Date | null
    checkedAt: Date | null
    checkedBy: Types.ObjectId | null
  } | null

  ticketLabel: string

  currency: CommerceCurrency

  // Price on the seller's purchase confirmation: the listing cap.
  acquisitionPrice: number
  // The current price. With a pricing strategy it is lowered by its
  // price-drop schedule, from originalListingPrice down to minimumPrice.
  listingPrice: number

  // Null on listings made before pricing strategies reached TockTrade.
  originalListingPrice: number | null
  minimumPrice: number | null
  pricingScheduleId: Types.ObjectId | null

  sellerFeeRateBps: number
  buyerFeeRateBps: number
  sellerFee: number
  buyerFee: number
  sellerProceeds: number

  // sha256 of the ticket's identity, used to refuse duplicates: the QR
  // code for bearer tickets, or platform + order + seat for transfers.
  ticketFingerprint: string

  platformOrderReference: string | null

  // The QR content, released only to the buyer after payment.
  qrPayload: string | null

  status: ExternalListingStatus
  reservedOrderId?: Types.ObjectId | null

  cancelledAt: Date | null
  soldAt: Date | null

  // Set when an admin takes an unsold listing down (status "removed").
  removal?: {
    reason: string
    removedAt: Date
    removedBy: Types.ObjectId
  } | null

  createdAt: Date
  updatedAt: Date
}

const ExternalResaleListingSchema =
  new Schema<IExternalResaleListing>(
    {
      sellerId: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      platform: {
        type: String,
        enum: EXTERNAL_TICKET_PLATFORMS,
        required: true,
      },

      platformName: {
        type: String,
        trim: true,
        maxlength: 80,
        default: null,
      },

      deliveryMethod: {
        type: String,
        enum: EXTERNAL_DELIVERY_METHODS,
        required: true,
      },

      event: {
        category: {
          type: String,
          enum: RESALE_CATEGORIES,
          default: "other",
        },
        name: {
          type: String,
          required: true,
          trim: true,
          maxlength: 160,
        },

        venueName: {
          type: String,
          required: true,
          trim: true,
          maxlength: 160,
        },

        city: {
          type: String,
          required: true,
          trim: true,
          maxlength: 80,
        },

        countryCode: {
          type: String,
          required: true,
          uppercase: true,
          minlength: 2,
          maxlength: 2,
        },

        startsAt: {
          type: Date,
          required: true,
          index: true,
        },
        timeZone: { type: String, default: null },
        endsAt: {
          type: Date,
          default: null,
        },
      },

      verification: {
        type: new Schema({
          status: {
            type: String,
            enum: ["pending", "approved", "rejected"],
            required: true,
          },
          submittedAt: { type: Date, required: true },
          reviewedAt: { type: Date, default: null },
          reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
          reason: { type: String, maxlength: 1000, default: null },
          transferEligible: { type: Boolean },
          sellerOwnsTicket: { type: Boolean },
          pricingStrategy: {
            type: String,
            enum: TICKET_PRICING_OPTIONS,
            default: "fixed_price",
          },
        }, { _id: false }),
        default: null,
      },

      verificationEvidence: {
        type: new Schema({
          ticketScreenshot: { type: String, required: true },
          purchaseEvidence: { type: String, required: true },
        }, { _id: false }),
        select: false,
        default: null,
      },

      dateCheck: {
        type: new Schema(
          {
            status: {
              type: String,
              enum: EXTERNAL_DATE_CHECK_STATUSES,
              required: true,
            },
            referenceSource: {
              type: String,
              enum: [
                "tickettock_event",
                "tocktrade_listings",
                null,
              ],
              default: null,
            },
            referenceStartsAt: {
              type: Date,
              default: null,
            },
            sellerStartsAt: {
              type: Date,
              default: null,
            },
            checkedAt: {
              type: Date,
              default: null,
            },
            checkedBy: {
              type: Schema.Types.ObjectId,
              ref: "User",
              default: null,
            },
          },
          {
            _id: false,
          },
        ),
        default: null,
      },

      ticketLabel: {
        type: String,
        required: true,
        trim: true,
        maxlength: 120,
      },

      currency: {
        type: String,
        enum: COMMERCE_CURRENCIES,
        required: true,
      },

      acquisitionPrice: {
        type: Number,
        required: true,
        min: 1,
      },

      listingPrice: {
        type: Number,
        required: true,
        min: 1,
      },

      originalListingPrice: {
        type: Number,
        min: 1,
        default: null,
      },

      minimumPrice: {
        type: Number,
        min: 1,
        default: null,
      },

      pricingScheduleId: {
        type: Schema.Types.ObjectId,
        ref: "PriceDropSchedule",
        default: null,
      },

      sellerFeeRateBps: {
        type: Number,
        required: true,
      },

      buyerFeeRateBps: {
        type: Number,
        required: true,
      },

      sellerFee: {
        type: Number,
        required: true,
      },

      buyerFee: {
        type: Number,
        required: true,
      },

      sellerProceeds: {
        type: Number,
        required: true,
        min: 1,
      },

      ticketFingerprint: {
        type: String,
        required: true,
      },

      platformOrderReference: {
        type: String,
        trim: true,
        maxlength: 80,
        default: null,
      },

      qrPayload: {
        type: String,
        maxlength: 4096,
        default: null,
        select: false,
      },

      status: {
        type: String,
        enum: EXTERNAL_LISTING_STATUSES,
        required: true,
        default: "active",
        index: true,
      },

      reservedOrderId: { type: Schema.Types.ObjectId, default: null },
      cancelledAt: {
        type: Date,
        default: null,
      },

      soldAt: {
        type: Date,
        default: null,
      },

      removal: {
        type: new Schema({
          reason: { type: String, required: true, maxlength: 1000 },
          removedAt: { type: Date, required: true },
          removedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
        }, { _id: false }),
        default: null,
      },
    },
    {
      timestamps: true,
    },
  )

ExternalResaleListingSchema.pre(
  "validate",
  function () {
    if (
      this.listingPrice >
      this.acquisitionPrice
    ) {
      this.invalidate(
        "listingPrice",
        "The listing price cannot exceed the price paid.",
      )
    }

    if (
      this.minimumPrice != null &&
      this.minimumPrice >
        this.listingPrice
    ) {
      this.invalidate(
        "minimumPrice",
        "The lowest price cannot exceed the current price.",
      )
    }
  },
)

// One live claim per ticket, across all sellers, forever once sold.
ExternalResaleListingSchema.index(
  {
    ticketFingerprint: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      status: {
        $in: LEGACY_CLAIMING_STATUSES,
      },
    },
  },
)

// Keep the legacy index unchanged; do not silently drop production indexes.
// This additional index atomically protects tickets awaiting human approval.
ExternalResaleListingSchema.index(
  { ticketFingerprint: 1 },
  {
    name: EXTERNAL_REVIEW_FINGERPRINT_INDEX,
    unique: true,
    partialFilterExpression: {
      status: { $in: EXTERNAL_LISTING_CLAIMING_STATUSES },
    },
  },
)

ExternalResaleListingSchema.index({ status: 1, "verification.submittedAt": 1 })

// Admin: listings whose date needs checking.
ExternalResaleListingSchema.index(
  {
    "dateCheck.status": 1,
  },
  {
    partialFilterExpression: {
      "dateCheck.status": "flagged",
    },
  },
)

ExternalResaleListingSchema.index({
  status: 1,
  "event.startsAt": 1,
})

const ExternalResaleListing =
  (models.ExternalResaleListing as Model<IExternalResaleListing>) ||
  model<IExternalResaleListing>(
    "ExternalResaleListing",
    ExternalResaleListingSchema,
  )

export default ExternalResaleListing
