// models/StripeWebhookEvent.ts

import {
  Schema,
  model,
  models,
  type Model,
} from "mongoose"

export const STRIPE_WEBHOOK_STATUSES =
  [
    "processing",
    "processed",
    "failed",
  ] as const

export type StripeWebhookStatus =
  (typeof STRIPE_WEBHOOK_STATUSES)[number]

export interface IStripeWebhookEvent {
  stripeEventId: string
  type: string
  status: StripeWebhookStatus
  attempts: number

  errorMessage:
    | string
    | null

  processedAt:
    | Date
    | null

  stripeCreatedAt: Date

  createdAt: Date
  updatedAt: Date
}

const StripeWebhookEventSchema =
  new Schema<IStripeWebhookEvent>(
    {
      stripeEventId: {
        type: String,
        required: true,
        unique: true,
        trim: true,
      },

      type: {
        type: String,
        required: true,
        trim: true,
        index: true,
      },

      status: {
        type: String,
        enum:
          STRIPE_WEBHOOK_STATUSES,
        required: true,
        default: "processing",
        index: true,
      },

      attempts: {
        type: Number,
        required: true,
        default: 1,
        min: 1,
      },

      errorMessage: {
        type: String,
        default: null,
      },

      processedAt: {
        type: Date,
        default: null,
      },

      stripeCreatedAt: {
        type: Date,
        required: true,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  )

const StripeWebhookEvent =
  (models.StripeWebhookEvent as
    | Model<IStripeWebhookEvent>
    | undefined) ??
  model<IStripeWebhookEvent>(
    "StripeWebhookEvent",
    StripeWebhookEventSchema,
  )

export default StripeWebhookEvent