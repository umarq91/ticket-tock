// types/price-drop.ts

export const PRICE_DROP_TYPES = [
  "fixed",
  "percentage",
] as const

export type PriceDropType =
  (typeof PRICE_DROP_TYPES)[number]

export const PRICE_DROP_SCHEDULE_STATUSES =
  [
    "draft",
    "scheduled",
    "active",
    "paused",
    "completed",
    "cancelled",
  ] as const

export type PriceDropScheduleStatus =
  (typeof PRICE_DROP_SCHEDULE_STATUSES)[number]

export const PRICE_DROP_TRIGGERS = [
  "time",
  "inventory",
  "time_or_inventory",
] as const

export type PriceDropTrigger =
  (typeof PRICE_DROP_TRIGGERS)[number]

export const PRICE_DROP_STRATEGIES = [
  "gentle_glide",
  "big_steps",
  "final_rush",
] as const

export type PriceDropStrategy =
  (typeof PRICE_DROP_STRATEGIES)[number]

export const TICKET_PRICING_OPTIONS = [
  "fixed_price",
  ...PRICE_DROP_STRATEGIES,
] as const

export type TicketPricingOption =
  (typeof TICKET_PRICING_OPTIONS)[number]

export interface PriceDropHistoryEntry {
  previousPrice: number
  newPrice: number
  reason:
    | "time"
    | "inventory"
    | "manual"
  appliedAt: Date
}
// What a schedule lowers: a promoter's ticket type, or a TockTrade listing
// (a TicketTock ticket, or a ticket from another app). Same strategies,
// same worker. Schedules saved before resale have no scope: ticket types.
export const PRICE_DROP_SCHEDULE_SCOPES = [
  "ticket_tier",
  "resale_listing",
  "external_resale_listing",
] as const

export type PriceDropScheduleScope =
  (typeof PRICE_DROP_SCHEDULE_SCOPES)[number]

export const RESALE_PRICE_DROP_SCOPES = [
  "resale_listing",
  "external_resale_listing",
] as const satisfies readonly PriceDropScheduleScope[]
