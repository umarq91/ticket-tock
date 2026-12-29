// lib/validation/eventImage.ts

import {
  z,
} from "zod"

export const EVENT_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const

export const MAX_EVENT_IMAGE_SIZE =
  100 * 1024 * 1024

export const presignEventImageSchema =
  z.object({
    filename: z
      .string()
      .trim()
      .min(1)
      .max(255),

    mimeType: z.enum(
      EVENT_IMAGE_TYPES,
    ),

    size: z
      .number()
      .int()
      .min(1)
      .max(
        MAX_EVENT_IMAGE_SIZE,
      ),

    kind: z.enum([
      "cover",
      "gallery",
    ]),
  })

export const confirmEventImageSchema =
  z.object({
    key: z
      .string()
      .trim()
      .min(1),

    kind: z.enum([
      "cover",
      "gallery",
    ]),

    alt: z
      .string()
      .trim()
      .max(300)
      .optional(),

    width: z
      .number()
      .int()
      .min(1)
      .optional(),

    height: z
      .number()
      .int()
      .min(1)
      .optional(),
  })

export const deleteEventImageSchema =
  z.object({
    key: z
      .string()
      .trim()
      .min(1),
  })