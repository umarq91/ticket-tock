// lib/events/ticketsRemaining.ts
//
// Whether buyers see how many tickets are left (Cantina build list item 5).
// The count is removed on the server, not just hidden on screen: when it is
// hidden, pages and APIs only get enough to run the quantity buttons
// (capped at the per-order maximum) and a "few left" flag where the
// promoter chose that. Promoters always see the real count in their
// dashboard. Sold out still shows as sold out.

export type TicketsRemainingDisplay =
  | "hidden"
  | "shown"
  | "low"

export const TICKETS_REMAINING_DISPLAYS: TicketsRemainingDisplay[] = [
  "hidden",
  "shown",
  "low",
]

// "Few left" shows at or under this many tickets unless the promoter sets
// their own number.
export const DEFAULT_LOW_THRESHOLD = 10

export interface TicketsRemainingSettings {
  ticketsRemainingDisplay?:
  | TicketsRemainingDisplay
  | null
  ticketsRemainingLowThreshold?:
  | number
  | null
}

// Events saved before this setting existed have no value: they keep
// showing counts, as they did. New events are created "hidden".
export function resolveTicketsRemainingDisplay(
  event: TicketsRemainingSettings,
): TicketsRemainingDisplay {
  return (
    event.ticketsRemainingDisplay ??
    "shown"
  )
}

export function resolveLowThreshold(
  event: TicketsRemainingSettings,
) {
  return (
    event.ticketsRemainingLowThreshold ??
    DEFAULT_LOW_THRESHOLD
  )
}

export interface PublicAvailability {
  // For the quantity buttons. The real count only when counts are shown;
  // otherwise capped at the per-order maximum.
  availableQuantity: number
  // The real count when buyers may see it, else null.
  remainingQuantity: number | null
  // True when the promoter chose "only when low" and few are left.
  fewLeft: boolean
}

export function publicAvailability({
  event,
  availableQuantity,
  maximumPurchase,
}: {
  event: TicketsRemainingSettings
  availableQuantity: number
  maximumPurchase?: number | null
}): PublicAvailability {
  const available =
    Math.max(
      availableQuantity,
      0,
    )

  const display =
    resolveTicketsRemainingDisplay(
      event,
    )

  if (display === "shown") {
    return {
      availableQuantity:
        available,
      remainingQuantity:
        available,
      fewLeft: false,
    }
  }

  const capped =
    Math.min(
      available,
      Math.max(
        maximumPurchase ?? 10,
        1,
      ),
    )

  return {
    availableQuantity:
      capped,
    remainingQuantity: null,
    fewLeft:
      display === "low" &&
      available > 0 &&
      available <=
      resolveLowThreshold(event),
  }
}
