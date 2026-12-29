// models/Event.ts

import { LEGACY_SPANISH_LOCALE } from "@/i18n/config"
import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

import {
  GeoPointSchema,
} from "@/models/schemas/GeoPointSchema"
import type {
  EventTranslation,
  LocalizedEventContent,
} from "@/types/event-content"
import type {
  GeoPoint,
  LocationSnapshot,
} from "@/types/location"

export const EVENT_CATEGORIES = [
  "sports",
  "concerts",
  "nightlife",
  "theater",
  "festivals",
  "comedy",
  "family",
  "other",
] as const

export const EVENT_STATUSES = [
  "draft",
  "pending_review",
  "published",
  "paused",
  "cancelled",
  "completed",
  "rejected",
] as const

export const EVENT_VISIBILITIES = [
  "public",
  "unlisted",
  "private",
] as const

export type EventCategory =
  (typeof EVENT_CATEGORIES)[number]

export type EventStatus =
  (typeof EVENT_STATUSES)[number]

export type EventVisibility =
  (typeof EVENT_VISIBILITIES)[number]

export type EventSourceLocale =
  | "es-MX"
  | "en"
  | "pt-BR"

export type EventTranslationStatus =
  | "pending"
  | "processing"
  | "complete"
  | "needs_review"
  | "failed"

export interface IEventImage {
  key: string
  url: string

  alt:
  | string
  | null

  width:
  | number
  | null

  height:
  | number
  | null

  mimeType: string
  size: number

  displayOrder: number
}

export interface IEvent {
  promoterId: Types.ObjectId
  venueId:
  | Types.ObjectId
  | null

  minimumAge:
  | number
  | null

  slug: string

  sourceLocale:
  EventSourceLocale

  content:
  LocalizedEventContent

  category:
  EventCategory

  status:
  EventStatus

  visibility:
  EventVisibility

  translationStatus:
  EventTranslationStatus

  featured: boolean

  // Promoter switch for the TicketTock Market. Missing counts as on.
  resaleEnabled: boolean

  // Whether buyers see how many tickets are left (Cantina item 5):
  // "hidden", "shown", or "low" (only "Few left" under the threshold).
  // New events start hidden; older events without a value show counts as
  // before. See lib/events/ticketsRemaining.ts.
  ticketsRemainingDisplay?:
  | "hidden"
  | "shown"
  | "low"
  | null

  ticketsRemainingLowThreshold?:
  | number
  | null

  // Rising stages: ticket types open one after another (in the order they
  // were added) as each sells out. Off = TicketTock price drops (default).
  ticketStages: boolean

  startsAt: Date

  endsAt:
  | Date
  | null

  doorsOpenAt:
  | Date
  | null

  timezone: string

  location:
  LocationSnapshot

  salesStartAt:
  | Date
  | null

  salesEndAt:
  | Date
  | null

  submittedAt:
  | Date
  | null

  publishedAt:
  | Date
  | null

  reviewedAt:
  | Date
  | null

  reviewedBy:
  | Types.ObjectId
  | null

  rejectionReason:
  | string
  | null

  cancelledAt:
  | Date
  | null

  cancelledBy:
  | Types.ObjectId
  | null

  cancellationReason:
  | string
  | null

  // A promoter's request to cancel an event that has sales. Sales are paused
  // while TicketTock reviews it; nothing is refunded until an admin approves.
  cancellationRequestedAt:
  | Date
  | null

  cancellationRequestedBy:
  | Types.ObjectId
  | null

  cancellationRequestReason:
  | string
  | null

  statusBeforeCancellationRequest:
  | EventStatus
  | null

  coverImage:
  | IEventImage
  | null

  galleryImages:
  IEventImage[]

  createdAt: Date
  updatedAt: Date
}

const EventTranslationSchema =
  new Schema<EventTranslation>(
    {
      title: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 180,
      },

      shortDescription: {
        type: String,
        default: null,
        trim: true,
        maxlength: 300,
      },

      description: {
        type: String,
        required: true,
        trim: true,
        minlength: 10,
        maxlength: 20000,
      },

      translationSource: {
        type: String,
        enum: [
          "provider",
          "manual",
          "machine",
        ],
        required: true,
      },

      translationStatus: {
        type: String,
        enum: [
          "original",
          "ready",
          "pending",
          "failed",
        ],
        required: true,
      },

      updatedAt: {
        type: Date,
        required: true,
        default: Date.now,
      },
    },
    {
      _id: false,
    },
  )

const LocalizedContentSchema =
  new Schema<LocalizedEventContent>(
    {
      es: {
        type:
          EventTranslationSchema,
        required: false,
      },

      en: {
        type:
          EventTranslationSchema,
        required: false,
      },

      pt: {
        type:
          EventTranslationSchema,
        required: false,
      },
    },
    {
      _id: false,
    },
  )

const LocationSnapshotSchema =
  new Schema<LocationSnapshot>(
    {
      venueName: {
        type: String,
        required: true,
        trim: true,
        maxlength: 160,
      },

      addressLine1: {
        type: String,
        required: true,
        trim: true,
        maxlength: 200,
      },

      addressLine2: {
        type: String,
        default: null,
        trim: true,
        maxlength: 200,
      },

      city: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100,
      },

      region: {
        type: String,
        default: null,
        trim: true,
        maxlength: 100,
      },

      postalCode: {
        type: String,
        default: null,
        trim: true,
        maxlength: 30,
      },

      country: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100,
      },

      countryCode: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        minlength: 2,
        maxlength: 2,
      },

      timezone: {
        type: String,
        required: true,
        trim: true,
      },

      mapboxId: {
        type: String,
        default: null,
      },

      geo: {
        type:
          GeoPointSchema,
        required: true,
      },
    },
    {
      _id: false,
    },
  )

const EventImageSchema =
  new Schema<IEventImage>(
    {
      key: {
        type: String,
        required: true,
        trim: true,
      },

      url: {
        type: String,
        required: true,
        trim: true,
      },

      alt: {
        type: String,
        default: null,
        trim: true,
        maxlength: 300,
      },

      width: {
        type: Number,
        default: null,
        min: 1,
      },

      height: {
        type: Number,
        default: null,
        min: 1,
      },

      mimeType: {
        type: String,
        required: true,
        enum: [
          "image/jpeg",
          "image/png",
          "image/webp",
          "image/avif",
        ],
      },

      size: {
        type: Number,
        required: true,
        min: 1,
      },

      displayOrder: {
        type: Number,
        required: true,
        default: 0,
        min: 0,
      },
    },
    {
      _id: false,
    },
  )

const EventSchema =
  new Schema<IEvent>(
    {
      promoterId: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      venueId: {
        type:
          Schema.Types.ObjectId,
        ref: "Venue",
        default: null,
        index: true,
      },

      minimumAge: {
        type: Number,
        default: null,
        min: 0,
        max: 100,
      },

      slug: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
        maxlength: 200,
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

      content: {
        type:
          LocalizedContentSchema,
        required: true,
      },

      category: {
        type: String,
        enum:
          EVENT_CATEGORIES,
        required: true,
        index: true,
      },

      status: {
        type: String,
        enum:
          EVENT_STATUSES,
        required: true,
        default: "draft",
        index: true,
      },

      visibility: {
        type: String,
        enum:
          EVENT_VISIBILITIES,
        required: true,
        default: "public",
      },

      translationStatus: {
        type: String,
        enum: [
          "pending",
          "processing",
          "complete",
          "needs_review",
          "failed",
        ],
        required: true,
        default: "pending",
      },

      featured: {
        type: Boolean,
        required: true,
        default: false,
      },

      resaleEnabled: {
        type: Boolean,
        required: true,
        default: true,
      },

      // No schema default on purpose: older events keep showing counts.
      // Create routes set "hidden" for new events.
      ticketsRemainingDisplay: {
        type: String,
        enum: [
          "hidden",
          "shown",
          "low",
        ],
        default: null,
      },

      ticketsRemainingLowThreshold: {
        type: Number,
        min: 1,
        max: 1000,
        default: null,
      },

      ticketStages: {
        type: Boolean,
        required: true,
        default: false,
      },

      coverImage: {
        type: EventImageSchema,
        default: null,
      },

      galleryImages: {
        type: [
          EventImageSchema,
        ],
        default: [],
      },

      startsAt: {
        type: Date,
        required: true,
        index: true,
      },

      endsAt: {
        type: Date,
        default: null,
      },

      doorsOpenAt: {
        type: Date,
        default: null,
      },

      timezone: {
        type: String,
        required: true,
        default:
          "America/Mexico_City",
      },

      location: {
        type:
          LocationSnapshotSchema,
        required: true,
      },

      salesStartAt: {
        type: Date,
        default: null,
      },

      salesEndAt: {
        type: Date,
        default: null,
      },

      submittedAt: {
        type: Date,
        default: null,
      },

      publishedAt: {
        type: Date,
        default: null,
      },

      reviewedAt: {
        type: Date,
        default: null,
      },

      reviewedBy: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },


      rejectionReason: {
        type: String,
        default: null,
        trim: true,
        maxlength: 2000,
      },

      cancelledAt: {
        type: Date,
        default: null,
      },

      cancelledBy: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      cancellationReason: {
        type: String,
        default: null,
        trim: true,
        maxlength: 2000,
      },

      cancellationRequestedAt: {
        type: Date,
        default: null,
        index: true,
      },

      cancellationRequestedBy: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      cancellationRequestReason: {
        type: String,
        default: null,
        trim: true,
        maxlength: 2000,
      },

      statusBeforeCancellationRequest: {
        type: String,
        enum: [
          ...EVENT_STATUSES,
          null,
        ],
        default: null,
      },

    },
    {
      timestamps: true,
      versionKey: false,
    },
  )

EventSchema.pre(
  "validate",
  function validateEvent() {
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
        "Content is required in the event source language",
      )
    }

    if (
      this.endsAt &&
      this.endsAt <=
      this.startsAt
    ) {
      this.invalidate(
        "endsAt",
        "Event end time must be after the start time",
      )
    }

    if (
      this.doorsOpenAt &&
      this.doorsOpenAt >=
      this.startsAt
    ) {
      this.invalidate(
        "doorsOpenAt",
        "Doors must open before the event starts",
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
        "Sales end must be after sales start",
      )
    }
  },
)

EventSchema.index({
  "location.geo": "2dsphere",
})

EventSchema.index({
  status: 1,
  visibility: 1,
  startsAt: 1,
})

EventSchema.index({
  promoterId: 1,
  status: 1,
  startsAt: -1,
})

EventSchema.index({
  "location.countryCode": 1,
  "location.city": 1,
  status: 1,
  startsAt: 1,
})

EventSchema.index({
  category: 1,
  status: 1,
  startsAt: 1,
})

const Event =
  (models.Event as
    | Model<IEvent>
    | undefined) ??
  model<IEvent>(
    "Event",
    EventSchema,
  )

export default Event