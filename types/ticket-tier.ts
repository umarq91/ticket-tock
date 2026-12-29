import {
  COMMERCE_CURRENCIES,
} from "@/types/commerce"

// types/ticket-tier.ts

export const TICKET_TIER_STATUSES = [
  "draft",
  "active",
  "paused",
  "sold_out",
  "ended",
] as const

export type TicketTierStatus =
  (typeof TICKET_TIER_STATUSES)[number]

// Same list as the commerce currencies, so a ticket tier can be priced in
// any currency a producer can be paid in (including Global Payouts
// countries such as Mexico). Which ones a producer may actually pick is
// still limited by getAllowedTicketCurrencies.
export const SUPPORTED_CURRENCIES =
  COMMERCE_CURRENCIES

export type SupportedCurrency =
  (typeof SUPPORTED_CURRENCIES)[number]

export interface LocalizedTicketTierText {
  name: string
  description?: string
}

export interface TicketTierContent {
  es?: LocalizedTicketTierText
  en?: LocalizedTicketTierText
  pt?: LocalizedTicketTierText
}

export interface TicketTierAvailability {
  total: number
  sold: number
  reserved: number
  available: number
}

export interface PublicTicketTier {
  id: string
  eventId: string
  content: TicketTierContent
  currency: SupportedCurrency
  originalPrice: number
  currentPrice: number
  minimumPrice: number
  minimumPurchase: number
  maximumPurchase: number
  availability: TicketTierAvailability
  status: TicketTierStatus
  salesStartAt?: Date
  salesEndAt?: Date
}