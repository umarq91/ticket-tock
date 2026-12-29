// models/Venue.ts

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
  GeoPoint,
} from "@/types/location"

export interface IVenue {
  promoterId: Types.ObjectId

  name: string
  slug: string

  address: string
  addressLine1: string
  addressLine2:
  | string
  | null

  city: string

  region:
  | string
  | null

  postalCode:
  | string
  | null

  country: string
  countryCode: string
  timezone: string

  mapboxId:
  | string
  | null

  geo: GeoPoint

  capacity:
  | number
  | null

  active: boolean

  createdAt: Date
  updatedAt: Date
}

const VenueSchema =
  new Schema<IVenue>(
    {
      promoterId: {
        type:
          Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      name: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 160,
      },

      slug: {
        type: String,
        required: true,
        trim: true,
        lowercase: true,
        maxlength: 180,
      },

      address: {
        type: String,
        required: true,
        trim: true,
        maxlength: 500,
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
        default:
          "America/Mexico_City",
      },

      mapboxId: {
        type: String,
        default: null,
        trim: true,
      },

      geo: {
        type:
          GeoPointSchema,
        required: true,
      },

      capacity: {
        type: Number,
        default: null,
        min: 1,
      },

      active: {
        type: Boolean,
        required: true,
        default: true,
      },
    },
    {
      timestamps: true,
      versionKey: false,
    },
  )

VenueSchema.index(
  {
    promoterId: 1,
    slug: 1,
  },
  {
    unique: true,
  },
)

VenueSchema.index({
  geo: "2dsphere",
})

VenueSchema.index({
  countryCode: 1,
  city: 1,
  active: 1,
})

const Venue =
  (models.Venue as
    | Model<IVenue>
    | undefined) ??
  model<IVenue>(
    "Venue",
    VenueSchema,
  )

export default Venue