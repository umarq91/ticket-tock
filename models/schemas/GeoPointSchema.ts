// models/schemas/GeoPointSchema.ts

import {
  Schema,
} from "mongoose"

import type {
  GeoPoint,
} from "@/types/location"

export const GeoPointSchema =
  new Schema<GeoPoint>(
    {
      type: {
        type: String,
        enum: ["Point"],
        required: true,
        default: "Point",
      },

      coordinates: {
        type: [Number],
        required: true,

        validate: {
          validator(
            coordinates:
              number[],
          ) {
            if (
              !Array.isArray(
                coordinates,
              ) ||
              coordinates.length !==
                2
            ) {
              return false
            }

            const [
              longitude,
              latitude,
            ] = coordinates

            return (
              Number.isFinite(
                longitude,
              ) &&
              Number.isFinite(
                latitude,
              ) &&
              longitude >= -180 &&
              longitude <= 180 &&
              latitude >= -90 &&
              latitude <= 90
            )
          },

          message:
            "Coordinates must be [longitude, latitude]",
        },
      },
    },
    {
      _id: false,
    },
  )