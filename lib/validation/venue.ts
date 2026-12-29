// lib/validation/venue.ts

import {
  z,
} from "zod"

export const createVenueSchema =
  z.object({
    name: z
      .string()
      .trim()
      .min(2)
      .max(160),

    addressQuery: z
      .string()
      .trim()
      .min(5)
      .max(500),

    addressLine2: z
      .string()
      .trim()
      .max(200)
      .optional(),

    capacity: z
      .number()
      .int()
      .min(1)
      .max(1000000)
      .optional(),

    language: z
      .enum([
        "es",
        "en",
        "pt",
      ])
      .default("es"),
  })

export const updateVenueSchema =
  z
    .object({
      name: z
        .string()
        .trim()
        .min(2)
        .max(160)
        .optional(),

      addressQuery: z
        .string()
        .trim()
        .min(5)
        .max(500)
        .optional(),

      addressLine2: z
        .string()
        .trim()
        .max(200)
        .nullable()
        .optional(),

      capacity: z
        .number()
        .int()
        .min(1)
        .max(1000000)
        .nullable()
        .optional(),

      language: z
        .enum([
          "es",
          "en",
          "pt",
        ])
        .optional(),

      active: z
        .boolean()
        .optional(),
    })
    .refine(
      (input) =>
        Object.keys(input)
          .length > 0,
      {
        message:
          "venue_update_required",
      },
    )

export type UpdateVenueInput =
  z.infer<
    typeof updateVenueSchema
  >

export type CreateVenueInput =
  z.infer<
    typeof createVenueSchema
  >