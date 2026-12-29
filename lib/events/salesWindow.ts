// lib/events/salesWindow.ts
//
// When ticket sales close (Cantina build list item 2). Sales can run until
// the event ENDS, not just until it starts: some venues keep selling at the
// door, with prices rising through the night. The event's own sales end
// (salesEndAt) decides; it may be any time up to the event's end. Older
// events without one close at the start, as before.

export interface SalesWindowFields {
  startsAt: Date
  endsAt?: Date | null
  salesEndAt?: Date | null
}

// The moment ticket sales (and TockTrade) close for an event.
export function eventSalesCloseAt(
  event: SalesWindowFields,
) {
  return (
    event.salesEndAt ??
    event.startsAt
  )
}

export function areEventSalesOpen(
  event: SalesWindowFields,
  now: Date = new Date(),
) {
  return (
    eventSalesCloseAt(event) >
    now
  )
}

// Latest allowed sales end: the event's end, or its start if it has none.
export function latestSalesEndAt(
  event: Pick<
    SalesWindowFields,
    "startsAt" | "endsAt"
  >,
) {
  return (
    event.endsAt ??
    event.startsAt
  )
}

// MongoDB filter for events buyers can still find and buy: not started yet,
// or started with sales still open. Use inside an $and.
export function salesStillOpenFilter(
  now: Date,
) {
  return {
    $or: [
      {
        startsAt: {
          $gt: now,
        },
      },
      {
        salesEndAt: {
          $gt: now,
        },
      },
    ],
  }
}

// Price drops reach the lowest price by the event start and stay there
// while sales go on during the event. Returns the drop schedule's end,
// moved back to the start when it would run past it (unless that leaves
// no time for drops at all, e.g. a ticket type added after the start).
export function clampPriceDropEndToEventStart({
  dropStartAt,
  dropEndAt,
  eventStartsAt,
}: {
  dropStartAt: Date
  dropEndAt: Date
  eventStartsAt: Date
}) {
  // No usable start time: leave the schedule as asked.
  if (
    !(eventStartsAt instanceof Date) ||
    Number.isNaN(eventStartsAt.getTime())
  ) {
    return dropEndAt
  }

  if (
    dropEndAt <= eventStartsAt ||
    dropStartAt >= eventStartsAt
  ) {
    return dropEndAt
  }

  return eventStartsAt
}
