// lib/commerce/externalEventSuggestions.ts
//
// Sell a ticket from another app:
// - suggestExternalEvents: as the seller types the event's name, suggest
//   matching TicketTock events and events other sellers already listed on
//   TockTrade, so one tap fills the name, venue, city and start time. Only
//   upcoming events, only what's needed to fill the form.
// - checkExternalEventDate: when the listing is saved, compare the seller's
//   start time with those same events (lib/commerce/eventDateMatch.ts).

import "server-only"

import { Types } from "mongoose"

import { dbConnect } from "@/lib/dbConnect"
import {
  checkEventDate,
  significantWords,
  type EventDateCandidate,
} from "@/lib/commerce/eventDateMatch"
import Event from "@/models/Event"
import ExternalResaleListing from "@/models/ExternalResaleListing"

export interface ExternalEventSuggestion {
  name: string
  venueName: string
  city: string
  countryCode: string
  startsAt: string
  // Where it came from: a TicketTock event, or another TockTrade listing.
  source: "tickettock" | "tocktrade"
}

const ACCENTS: Record<string, string> = {
  a: "[aáàâäã]",
  e: "[eéèêë]",
  i: "[iíìîï]",
  o: "[oóòôöõ]",
  u: "[uúùûü]",
  n: "[nñ]",
  c: "[cç]",
}

// "lollapalooza" also matches "Lollapalooza", "estadio" matches "Estádio".
function accentInsensitivePattern(query: string) {
  return query
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split("")
    .map((char) => ACCENTS[char] ?? char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("")
}

const SIX_HOURS = 6 * 60 * 60 * 1000

const PUBLIC_EVENT_STATUSES = ["published", "paused", "completed"] as const

function eventTitleFilter(pattern: string) {
  return {
    $or: [
      { "content.es.title": { $regex: pattern, $options: "i" } },
      { "content.en.title": { $regex: pattern, $options: "i" } },
      { "content.pt.title": { $regex: pattern, $options: "i" } },
    ],
  }
}

interface EventLean {
  content?: {
    es?: { title?: string } | null
    en?: { title?: string } | null
    pt?: { title?: string } | null
  }
  location?: { venueName?: string; city?: string; countryCode?: string }
  startsAt: Date
  endsAt?: Date | null
}

function eventTitles(event: EventLean) {
  return [event.content?.es?.title, event.content?.en?.title, event.content?.pt?.title].filter(
    (title): title is string => Boolean(title),
  )
}

export async function suggestExternalEvents(query: string): Promise<ExternalEventSuggestion[]> {
  const trimmed = query.trim()

  if (trimmed.length < 2 || trimmed.length > 100) {
    return []
  }

  await dbConnect()

  const pattern = accentInsensitivePattern(trimmed)
  const since = new Date(Date.now() - SIX_HOURS)

  const [events, listings] = await Promise.all([
    Event.find({
      status: { $in: ["published", "paused"] },
      visibility: "public",
      startsAt: { $gte: since },
      ...eventTitleFilter(pattern),
    })
      .sort({ startsAt: 1 })
      .limit(6)
      .select("content.es.title content.en.title content.pt.title location startsAt")
      .lean<EventLean[]>(),
    ExternalResaleListing.find({
      status: { $in: ["active", "reserved", "sold"] },
      "event.startsAt": { $gte: since },
      "event.name": { $regex: pattern, $options: "i" },
    })
      .sort({ "event.startsAt": 1 })
      .limit(60)
      .select("event")
      .lean(),
  ])

  const seen = new Set<string>()
  const suggestions: ExternalEventSuggestion[] = []

  function add(suggestion: ExternalEventSuggestion) {
    const key = [
      suggestion.name.trim().toLowerCase(),
      suggestion.venueName.trim().toLowerCase(),
      suggestion.startsAt,
    ].join("|")

    if (seen.has(key) || suggestions.length >= 6) return
    seen.add(key)
    suggestions.push(suggestion)
  }

  // TicketTock events first: their start time is the promoter's own.
  for (const event of events) {
    const name =
      eventTitles(event).find((title) => new RegExp(pattern, "i").test(title)) ?? eventTitles(event)[0]

    if (!name) continue

    add({
      name,
      venueName: event.location?.venueName ?? "",
      city: event.location?.city ?? "",
      countryCode: event.location?.countryCode ?? "MX",
      startsAt: event.startsAt.toISOString(),
      source: "tickettock",
    })
  }

  for (const listing of listings) {
    const event = listing.event

    if (!event?.name || !event.startsAt) continue

    add({
      name: event.name,
      venueName: event.venueName ?? "",
      city: event.city ?? "",
      countryCode: event.countryCode ?? "MX",
      startsAt: event.startsAt.toISOString(),
      source: "tocktrade",
    })
  }

  return suggestions
}

// Compares a new listing's start time with TicketTock events and other
// sellers' listings of the same event.
export async function checkExternalEventDate({
  event,
  sellerId,
}: {
  event: { name: string; venueName: string; city: string; startsAt: Date }
  sellerId: string
}) {
  await dbConnect()

  // Search by the event name's longest word, then compare properly.
  const keyword = significantWords(event.name).sort((a, b) => b.length - a.length)[0]

  if (!keyword || keyword.length < 3) {
    return checkEventDate(event, [])
  }

  const pattern = accentInsensitivePattern(keyword)
  const since = new Date(Date.now() - SIX_HOURS)

  const [events, listings] = await Promise.all([
    Event.find({
      status: { $in: [...PUBLIC_EVENT_STATUSES] },
      // A week back, so a festival that already began still counts.
      startsAt: { $gte: new Date(Date.now() - 7 * 4 * SIX_HOURS) },
      ...eventTitleFilter(pattern),
    })
      .sort({ startsAt: 1 })
      .limit(100)
      .select("content.es.title content.en.title content.pt.title location startsAt endsAt")
      .lean<EventLean[]>(),
    ExternalResaleListing.find({
      // The seller's own listings don't count: a wrong date would confirm
      // itself.
      sellerId: { $ne: new Types.ObjectId(sellerId) },
      status: { $in: ["active", "reserved", "sold"] },
      "event.startsAt": { $gte: since },
      "event.name": { $regex: pattern, $options: "i" },
      // Listings that were flagged themselves are no reference.
      "dateCheck.status": { $nin: ["flagged"] },
    })
      .limit(200)
      .select("event")
      .lean(),
  ])

  const candidates: EventDateCandidate[] = []

  for (const found of events) {
    for (const title of eventTitles(found)) {
      candidates.push({
        source: "tickettock_event",
        name: title,
        venueName: found.location?.venueName ?? "",
        city: found.location?.city ?? "",
        startsAt: found.startsAt,
        endsAt: found.endsAt ?? null,
      })
    }
  }

  for (const listing of listings) {
    if (!listing.event?.startsAt) continue

    candidates.push({
      source: "tocktrade_listings",
      name: listing.event.name,
      venueName: listing.event.venueName ?? "",
      city: listing.event.city ?? "",
      startsAt: listing.event.startsAt,
    })
  }

  return checkEventDate(event, candidates)
}
