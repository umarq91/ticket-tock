// types/support-ticket.ts

export const SUPPORT_TICKET_STATUSES = [
  "open",
  "in_progress",
  "waiting_on_customer",
  "waiting_on_support",
  "resolved",
  "closed",
] as const

export type SupportTicketStatus =
  (typeof SUPPORT_TICKET_STATUSES)[number]

export const SUPPORT_TICKET_PRIORITIES = [
  "low",
  "normal",
  "high",
  "urgent",
] as const

export type SupportTicketPriority =
  (typeof SUPPORT_TICKET_PRIORITIES)[number]

export const SUPPORT_TICKET_CATEGORIES = [
  "account",
  "payment",
  "ticket_purchase",
  "refund",
  "event",
  "promoter",
  "technical",
  "other",
] as const

export type SupportTicketCategory =
  (typeof SUPPORT_TICKET_CATEGORIES)[number]