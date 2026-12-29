// lib/validation/checkoutSession.ts

import {
  z,
} from "zod"

export const createCheckoutSessionSchema =
  z.object({
    orderId: z
      .string()
      .trim()
      .min(1),
  })