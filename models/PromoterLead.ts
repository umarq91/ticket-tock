// models/PromoterLead.ts

// A promoter who filled in "Prefer to talk first?" on /para-productores.
// Saved so no lead is lost if an email fails.

import {
  Schema,
  model,
  models,
  type Model,
} from "mongoose"

export const PROMOTER_LEAD_EVENT_VOLUMES = [
  "first",
  "1-2",
  "3-5",
  "6+",
] as const

export type PromoterLeadEventVolume =
  (typeof PROMOTER_LEAD_EVENT_VOLUMES)[number]

export interface IPromoterLead {
  name: string
  company: string
  email: string
  phone: string | null
  eventsPerMonth: PromoterLeadEventVolume
  message: string | null
  locale: string
  utm: Record<string, string>
  notifiedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const PromoterLeadSchema =
  new Schema<IPromoterLead>(
    {
      name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100,
      },
      company: {
        type: String,
        required: true,
        trim: true,
        maxlength: 120,
      },
      email: {
        type: String,
        required: true,
        trim: true,
        lowercase: true,
        maxlength: 200,
        index: true,
      },
      phone: {
        type: String,
        trim: true,
        maxlength: 40,
        default: null,
      },
      eventsPerMonth: {
        type: String,
        enum: PROMOTER_LEAD_EVENT_VOLUMES,
        required: true,
      },
      message: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: null,
      },
      locale: {
        type: String,
        required: true,
      },
      utm: {
        type: Schema.Types.Mixed,
        default: {},
      },
      notifiedAt: {
        type: Date,
        default: null,
      },
    },
    {
      timestamps: true,
    },
  )

const PromoterLead =
  (models.PromoterLead as Model<IPromoterLead>) ||
  model<IPromoterLead>(
    "PromoterLead",
    PromoterLeadSchema,
  )

export default PromoterLead
