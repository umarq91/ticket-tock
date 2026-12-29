// lib/validation/refund.ts

import {
  z,
} from "zod"

export const requestRefundSchema =
  z.object({
    ticketIds: z
      .array(
        z
          .string()
          .trim()
          .min(1),
      )
      .min(1)
      .max(20)
      .refine(
        (ticketIds) =>
          new Set(ticketIds)
            .size ===
          ticketIds.length,
        {
          message:
            "duplicate_ticket_ids",
        },
      ),

    reason: z
      .string()
      .trim()
      .max(1000)
      .optional(),
  })