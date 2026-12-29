// lib/commerce/eventDateMatch.ts
//
// Sellers of tickets from other apps type the event's start time, and the
// buyer's protection (claim windows, transfer deadline, payout date) runs
// off it. To catch a wrong date, a new listing is compared with what we
// already know about the same event: a TicketTock event, or other TockTrade
// listings. If the seller's time is more than 1 hour off, the listing is
// flagged in Admin and its payouts wait until someone checks.
//
// Pure (no database): the queries are in lib/commerce/externalEventSuggestions.ts,
// the tests in scripts/test-other-app-protections.mjs.

export const DATE_MISMATCH_TOLERANCE_MS =
  60 * 60 * 1000

export type EventDateReferenceSource =
  | "tickettock_event"
  | "tocktrade_listings"

export interface EventDateCandidate {
  source: EventDateReferenceSource
  name: string
  venueName: string
  city: string
  startsAt: Date
  // A TicketTock event over several days (a festival): any start time
  // between startsAt and endsAt matches.
  endsAt?: Date | null
}

export interface EventDateCheckResult {
  // matched: a known event at this time. flagged: a known event, but at a
  // different time. no_reference: nothing to compare with.
  status:
    | "matched"
    | "flagged"
    | "no_reference"
  referenceSource: EventDateReferenceSource | null
  referenceStartsAt: Date | null
}

// Words too common to tell events apart.
const STOP_WORDS = new Set([
  "de",
  "del",
  "la",
  "el",
  "los",
  "las",
  "en",
  "y",
  "e",
  "the",
  "and",
  "of",
  "in",
  "at",
  "do",
  "da",
  "dos",
  "das",
  "no",
  "na",
  "tour",
  "live",
  "ao",
  "vivo",
  "concierto",
  "show",
])

export function normalizeEventText(
  value: string,
) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

export function significantWords(
  value: string,
) {
  return normalizeEventText(value)
    .split(" ")
    .filter(
      (word) =>
        word.length >= 2 &&
        !STOP_WORDS.has(word),
    )
}

// Same event name: one name's words all appear in the other ("Lollapalooza
// Mexico" and "Lollapalooza Mexico 2027"), or at least two words and half of them are shared.
export function sameEventName(
  first: string,
  second: string,
) {
  const a =
    new Set(
      significantWords(first),
    )
  const b =
    new Set(
      significantWords(second),
    )

  if (a.size === 0 || b.size === 0) {
    return false
  }

  let shared = 0

  for (const word of a) {
    if (b.has(word)) {
      shared += 1
    }
  }

  const smaller =
    Math.min(a.size, b.size)
  const larger =
    Math.max(a.size, b.size)

  return (
    shared === smaller ||
    (shared >= 2 &&
      shared / larger >= 0.5)
  )
}

// Same place: same city, or the venue names share a word. A missing venue
// or city doesn't rule a candidate out.
export function samePlace(
  first: {
    venueName: string
    city: string
  },
  second: {
    venueName: string
    city: string
  },
) {
  const cityA =
    normalizeEventText(first.city)
  const cityB =
    normalizeEventText(second.city)

  if (cityA && cityB && cityA === cityB) {
    return true
  }

  const venueA =
    significantWords(
      first.venueName,
    )
  const venueB =
    new Set(
      significantWords(
        second.venueName,
      ),
    )

  if (
    venueA.length === 0 ||
    venueB.size === 0
  ) {
    return !cityA || !cityB
  }

  return venueA.some(
    (word) => venueB.has(word),
  )
}

// Compares the seller's event with the candidates: TicketTock events win
// over other listings. A same-named event on several days (a festival)
// matches if any of its days is within the tolerance.
export function checkEventDate(
  event: {
    name: string
    venueName: string
    city: string
    startsAt: Date
  },
  candidates: EventDateCandidate[],
): EventDateCheckResult {
  const relevant =
    candidates.filter(
      (candidate) =>
        sameEventName(
          event.name,
          candidate.name,
        ) &&
        samePlace(
          event,
          candidate,
        ),
    )

  for (const source of [
    "tickettock_event",
    "tocktrade_listings",
  ] as const) {
    const fromSource =
      relevant.filter(
        (candidate) =>
          candidate.source === source,
      )

    if (fromSource.length === 0) {
      continue
    }

    const distance =
      (candidate: EventDateCandidate) => {
        const time =
          event.startsAt.getTime()
        const start =
          candidate.startsAt.getTime()
        const end =
          candidate.endsAt &&
          candidate.endsAt.getTime() >
            start
            ? candidate.endsAt.getTime()
            : start

        if (time >= start && time <= end) {
          return 0
        }

        return time < start
          ? start - time
          : time - end
      }

    const closest =
      fromSource.reduce(
        (best, candidate) =>
          distance(candidate) <
          distance(best)
            ? candidate
            : best,
      )

    const difference =
      distance(closest)

    return {
      status:
        difference >
        DATE_MISMATCH_TOLERANCE_MS
          ? "flagged"
          : "matched",
      referenceSource: source,
      referenceStartsAt:
        closest.startsAt,
    }
  }

  return {
    status: "no_reference",
    referenceSource: null,
    referenceStartsAt: null,
  }
}
