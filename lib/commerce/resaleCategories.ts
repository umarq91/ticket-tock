// Shared by the listing form, API validators, database schema and market filters.
// The stable values are stored on event.category. Translate them only for display.
export const RESALE_CATEGORIES = [
  "sports",
  "concerts",
  "nightlife",
  "theater",
  "festivals",
  "comedy",
  "family",
  "other",
] as const

export type ResaleCategory = (typeof RESALE_CATEGORIES)[number]
