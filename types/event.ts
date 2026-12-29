export const EVENT_CATEGORIES = [
  "All",
  "Sports",
  "Concerts",
  "Nightlife",
  "Theater",
  "Festivals",
  "Comedy",
  "Family",
  "Other",
] as const

export type EventSalesStatus =
  | "coming_soon"
  | "on_sale"
  | "sales_ended"

export type EventCategory =
  (typeof EVENT_CATEGORIES)[number]

// One ticket type of an event, listed on its home card when the event has
// several (cheapest first).
export interface TicketOption {
  id: string
  name: string
  currentPrice: number
  originalPrice: number
  salesStatus: EventSalesStatus
}

export interface TicketTockEvent {
  id: string
  slug: string
  title: string

  lastPriceChangeAt: string | null

  category: Exclude<
    EventCategory,
    "All"
  >

  image: string

  venue: string
  location: string
  latitude: number | null
  longitude: number | null

  distanceLabel?:
  | string
  | null

  dateLabel: string
  startsAt: string

  originalPrice: number
  currentPrice: number

  pricingStatus:
  | "scheduled"
  | "final_price"
  | "fixed"

  currency:
  | "CLP"
  | "USD"
  | "EUR"
  | "GBP"

  salesStatus:
  EventSalesStatus

  salesStartAt:
  | string
  | null

  discountPercentage: number


  discountedTicketsRemaining:
  number

  totalTicketsQuantity:
  number

  ticketTierId: string
  ticketName: string


  nextPriceDropAt:
  | string
  | null

  featured?: boolean

  // Every ticket type, when the event has more than one.
  ticketOptions?: TicketOption[]
}