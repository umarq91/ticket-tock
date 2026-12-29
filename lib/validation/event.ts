// lib/validation/event.ts

import { localeSchema } from "@/lib/validation/locale"
import {
  z,
} from "zod"

const eventContentSchema =
  z.object({
    title: z
      .string()
      .trim()
      .min(3)
      .max(160),

    summary: z
      .string()
      .trim()
      .min(10)
      .max(300),

    description: z
      .string()
      .trim()
      .min(20)
      .max(10000),
  })

const locationSchema =
  z.object({
    venueName: z
      .string()
      .trim()
      .min(2)
      .max(160),

    addressLine1: z
      .string()
      .trim()
      .min(1)
      .max(200),

    addressLine2: z
      .string()
      .trim()
      .max(200)
      .nullable()
      .optional(),

    city: z
      .string()
      .trim()
      .min(1)
      .max(100),

    region: z
      .string()
      .trim()
      .max(100)
      .nullable()
      .optional(),

    postalCode: z
      .string()
      .trim()
      .max(30)
      .nullable()
      .optional(),

    country: z
      .string()
      .trim()
      .min(1)
      .max(100),

    countryCode: z
      .string()
      .trim()
      .length(2)
      .transform(
        (value) =>
          value.toUpperCase(),
      ),

    timezone: z
      .string()
      .trim()
      .min(1)
      .max(100),

    mapboxId: z
      .string()
      .trim()
      .nullable()
      .optional(),

    geo: z.object({
      type: z.literal(
        "Point",
      ),

      coordinates: z.tuple([
        z.number(),
        z.number(),
      ]),
    }),
  })

export const createEventSchema =
  z
    .object({
      sourceLocaleHint: localeSchema
        .default(
          "es-MX",
        ),

      content:
        eventContentSchema,

      category: z.enum([
        "sports",
        "concerts",
        "nightlife",
        "theater",
        "festivals",
        "comedy",
        "family",
        "other",
      ]),

      location:
        locationSchema,

      startsAt:
        z.coerce.date(),

      endsAt:
        z.coerce.date(),

      salesStartAt:
        z.coerce.date(),

      salesEndAt:
        z.coerce.date(),

      timezone: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .default(
          "America/Mexico_City",
        ),

      minimumAge: z
        .number()
        .int()
        .min(0)
        .max(100)
        .optional(),

      visibility: z
        .enum([
          "public",
          "unlisted",
        ])
        .default(
          "public",
        ),
    })
    .superRefine(
      (
        event,
        context,
      ) => {
        const now =
          new Date()

        if (
          event.timezone !==
          event.location.timezone
        ) {
          context.addIssue({
            code:
              z.ZodIssueCode.custom,
            path: [
              "timezone",
            ],
            message:
              "timezone_mismatch",
          })
        }

        if (
          event.startsAt <= now
        ) {
          context.addIssue({
            code:
              z.ZodIssueCode.custom,
            path: [
              "startsAt",
            ],
            message:
              "event_start_in_past",
          })
        }

        if (
          event.salesEndAt <=
          now
        ) {
          context.addIssue({
            code:
              z.ZodIssueCode.custom,
            path: [
              "salesEndAt",
            ],
            message:
              "sales_end_in_past",
          })
        }

        if (
          event.endsAt <=
          event.startsAt
        ) {
          context.addIssue({
            code:
              z.ZodIssueCode.custom,
            path: [
              "endsAt",
            ],
            message:
              "event_end_before_start",
          })
        }

        if (
          event.salesEndAt <=
          event.salesStartAt
        ) {
          context.addIssue({
            code:
              z.ZodIssueCode.custom,
            path: [
              "salesEndAt",
            ],
            message:
              "sales_end_before_start",
          })
        }

        // Sales may run until the event ends (Cantina item 2).
        if (
          event.salesEndAt >
          event.endsAt
        ) {
          context.addIssue({
            code:
              z.ZodIssueCode.custom,
            path: [
              "salesEndAt",
            ],
            message:
              "sales_end_after_event_end",
          })
        }
      },
    )

export type CreateEventInput =
  z.infer<
    typeof createEventSchema
  >