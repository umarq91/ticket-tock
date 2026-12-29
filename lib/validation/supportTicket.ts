// lib/validation/supportTicket.ts

import {
  z,
} from "zod"

import {
  SUPPORT_TICKET_CATEGORIES,
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_STATUSES,
} from "@/types/support-ticket"

export const createSupportTicketSchema =
  z.object({
    subject: z
      .string()
      .trim()
      .min(4)
      .max(160),

    category: z.enum(
      SUPPORT_TICKET_CATEGORIES,
    ),

    message: z
      .string()
      .trim()
      .min(10)
      .max(10000),
  })

export const createSupportMessageSchema =
  z.object({
    message: z
      .string()
      .trim()
      .min(1)
      .max(10000),

    internalNote: z
      .boolean()
      .default(false),
  })

export const updateSupportTicketSchema =
  z.object({
    status: z
      .enum(
        SUPPORT_TICKET_STATUSES,
      )
      .optional(),

    priority: z
      .enum(
        SUPPORT_TICKET_PRIORITIES,
      )
      .optional(),

    assignedToId: z
      .string()
      .trim()
      .nullable()
      .optional(),
  })

export type CreateSupportTicketInput =
  z.infer<
    typeof createSupportTicketSchema
  >