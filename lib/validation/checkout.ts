// lib/validation/checkout.ts

import {
  z,
} from "zod"

export const reserveTicketsSchema =
  z.object({
    ticketTierId: z
      .string()
      .trim()
      .min(1),

    quantity: z
      .number()
      .int()
      .min(1)
      .max(20),
  })