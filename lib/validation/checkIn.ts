// lib/validation/checkIn.ts

import {
  z,
} from "zod"

export const checkInTicketSchema =
  z.object({
    token: z
      .string()
      .trim()
      .min(20)
      .max(1000),
  })