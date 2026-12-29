// lib/checkin/doorList.ts
//
// Door control (California Cantina build list item 8). The guest list a
// door phone downloads before doors open, so it can keep scanning when the
// venue's signal drops, plus the batch check-in used when it syncs and
// when the door taps a name on the list.
//
// Offline scanning never needs the QR secret: each ticket already stores
// the sha-256 of its QR (qrTokenHash). The phone hashes what it scans and
// looks it up in the downloaded list, so a made-up QR still fails.

import "server-only"

import {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  checkInWindow,
  checkInWindowError,
  DOOR_LIST_STATUSES,
  doorCounts,
  doorDisplayName,
  shortTicketCode,
  type DoorCounts,
  type SyncItem,
} from "@/lib/checkin/doorRules"
import {
  can,
  type PromoterAccess,
} from "@/lib/team/permissions"
import Event from "@/models/Event"
import Ticket from "@/models/Ticket"
import TicketTier from "@/models/TicketTier"
import User from "@/models/User"

type Locale = "en" | "es-MX" | "pt-BR"

type LocalizedContent = {
  es?: Record<string, unknown> | null
  en?: Record<string, unknown> | null
  pt?: Record<string, unknown> | null
} | null | undefined

function pick(
  content: LocalizedContent,
  field: string,
  locale: Locale,
) {
  const order =
    locale === "en"
      ? ["en", "es", "pt"] as const
      : locale === "pt-BR"
        ? ["pt", "es", "en"] as const
        : ["es", "en", "pt"] as const

  for (const key of order) {
    const value = content?.[key]?.[field]
    if (typeof value === "string" && value.trim()) return value
  }

  return null
}

export interface DoorEvent {
  id: string
  title: string | null
  startsAt: string
  endsAt: string | null
  doorsOpenAt: string | null
  timezone: string
  venueName: string | null
  city: string | null
  checkInOpensAt: string
  checkInClosesAt: string
}

export interface DoorTicket {
  publicId: string
  code: string
  ticketNumber: number
  // sha-256 of the QR, for offline scanning in the app.
  tokenHash: string
  name: string | null
  email: string | null
  tierName: string | null
  status: (typeof DOOR_LIST_STATUSES)[number]
  checkedInAt: string | null
}

export interface DoorList {
  event: DoorEvent
  counts: DoorCounts
  tickets: DoorTicket[]
  showsFullNames: boolean
  generatedAt: string
}

export type DoorAccessError =
  | "invalid_event_id"
  | "event_not_found"
  | "event_not_checkable"

const EVENT_FIELDS = [
  "promoterId",
  "content",
  "status",
  "startsAt",
  "endsAt",
  "doorsOpenAt",
  "timezone",
  "location",
].join(" ")

export async function loadDoorEvent(eventId: string) {
  if (!Types.ObjectId.isValid(eventId)) {
    return { ok: false as const, error: "invalid_event_id" as const }
  }

  await dbConnect()

  const event =
    await Event.findById(eventId)
      .select(EVENT_FIELDS)
      .lean()

  if (!event) {
    return { ok: false as const, error: "event_not_found" as const }
  }

  if (!["published", "completed"].includes(event.status)) {
    return { ok: false as const, error: "event_not_checkable" as const }
  }

  return { ok: true as const, event }
}

type LoadedEvent = Extract<
  Awaited<ReturnType<typeof loadDoorEvent>>,
  { ok: true }
>["event"]

function describeEvent(
  event: LoadedEvent,
  locale: Locale,
): DoorEvent {
  const window = checkInWindow(event)

  return {
    id: event._id.toString(),
    title: pick(event.content as LocalizedContent, "title", locale),
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt?.toISOString() ?? null,
    doorsOpenAt: event.doorsOpenAt?.toISOString() ?? null,
    timezone: event.timezone,
    venueName: event.location?.venueName ?? null,
    city: event.location?.city ?? null,
    checkInOpensAt: window.opensAt.toISOString(),
    checkInClosesAt: window.closesAt.toISOString(),
  }
}

/** The whole door list for one event. Caller has checked checkin.scan. */
export async function buildDoorList({
  event,
  access,
  locale,
}: {
  event: LoadedEvent
  access: PromoterAccess
  locale: Locale
}): Promise<DoorList> {
  await dbConnect()

  const showsFullNames = can(access, "customers.view")

  const tickets =
    await Ticket.find({
      eventId: event._id,
      status: { $in: DOOR_LIST_STATUSES },
    })
      .select(
        "+qrTokenHash publicId ticketNumber holderName holderEmail customerId ticketTierId status checkedInAt",
      )
      .sort({ ticketNumber: 1, _id: 1 })
      .lean()

  const customerIds = [
    ...new Set(tickets.map((ticket) => ticket.customerId.toString())),
  ]
  const tierIds = [
    ...new Set(tickets.map((ticket) => ticket.ticketTierId.toString())),
  ]

  const [customers, tiers] = await Promise.all([
    customerIds.length
      ? User.find({ _id: { $in: customerIds } })
        .select("name email")
        .lean()
      : [],
    tierIds.length
      ? TicketTier.find({ _id: { $in: tierIds } })
        .select("content")
        .lean()
      : [],
  ])

  const customerById = new Map(
    customers.map((customer) => [customer._id.toString(), customer]),
  )
  const tierNameById = new Map(
    tiers.map((tier) => [
      tier._id.toString(),
      pick(tier.content as LocalizedContent, "name", locale),
    ]),
  )

  const rows: DoorTicket[] = tickets.map((ticket) => {
    const customer = customerById.get(ticket.customerId.toString())

    return {
      publicId: ticket.publicId,
      code: shortTicketCode(ticket.publicId),
      ticketNumber: ticket.ticketNumber,
      tokenHash: ticket.qrTokenHash,
      name: doorDisplayName(
        ticket.holderName ?? customer?.name ?? null,
        showsFullNames,
      ),
      email: showsFullNames
        ? ticket.holderEmail ?? customer?.email ?? null
        : null,
      tierName: tierNameById.get(ticket.ticketTierId.toString()) ?? null,
      status: ticket.status as DoorTicket["status"],
      checkedInAt: ticket.checkedInAt?.toISOString() ?? null,
    }
  })

  // Names first (A–Z), then tickets with no name, by number.
  rows.sort((a, b) => {
    if (a.name && b.name) {
      return a.name.localeCompare(b.name, locale) ||
        a.ticketNumber - b.ticketNumber
    }
    if (a.name) return -1
    if (b.name) return 1
    return a.ticketNumber - b.ticketNumber
  })

  return {
    event: describeEvent(event, locale),
    counts: doorCounts(rows.map((row) => row.status)),
    tickets: rows,
    showsFullNames,
    generatedAt: new Date().toISOString(),
  }
}

/** Just the counts, for the live number at the door. */
export async function loadDoorCounts(eventId: Types.ObjectId) {
  await dbConnect()

  const grouped =
    await Ticket.aggregate<{ _id: string; count: number }>([
      {
        $match: {
          eventId,
          status: { $in: DOOR_LIST_STATUSES },
        },
      },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ])

  const statuses: string[] = []
  for (const group of grouped) {
    for (let index = 0; index < group.count; index += 1) {
      statuses.push(group._id)
    }
  }

  return doorCounts(statuses)
}

export type CheckInOutcome =
  | "checked_in"
  | "already_used"
  | "not_found"
  | "not_valid"
  | "check_in_not_open"
  | "check_in_closed"

export interface CheckInResult {
  key: string
  publicId: string | null
  outcome: CheckInOutcome
  // The ticket's status when it was not valid (refunded, listed …).
  status?: string
  checkedInAt?: string | null
  // already_used by the same person (e.g. a scan that reached us just
  // before the phone's signal dropped, then queued again offline).
  byYou?: boolean
}

/**
 * Checks tickets in for one event: offline scans (by QR hash) and taps on
 * the guest list (by ticket id). Each ticket is checked in at most once
 * (active → used, atomically); a ticket of another event is "not_found".
 */
export async function applyCheckIns({
  event,
  items,
  actorId,
}: {
  event: LoadedEvent
  items: SyncItem[]
  actorId: string
}): Promise<CheckInResult[]> {
  await dbConnect()

  const hashes = items
    .map((item) => item.tokenHash)
    .filter((value): value is string => Boolean(value))
  const publicIds = items
    .map((item) => item.publicId)
    .filter((value): value is string => Boolean(value))

  const or: Record<string, unknown>[] = []
  if (hashes.length) or.push({ qrTokenHash: { $in: hashes } })
  if (publicIds.length) or.push({ publicId: { $in: publicIds } })

  const tickets = or.length
    ? await Ticket.find({
      eventId: event._id,
      $or: or,
    })
      .select("+qrTokenHash publicId status checkedInAt checkedInBy")
      .lean()
    : []

  const byHash = new Map(tickets.map((ticket) => [ticket.qrTokenHash, ticket]))
  const byPublicId = new Map(tickets.map((ticket) => [ticket.publicId, ticket]))

  const actor = new Types.ObjectId(actorId)
  const results: CheckInResult[] = []

  for (const item of items) {
    const ticket = item.tokenHash
      ? byHash.get(item.tokenHash)
      : item.publicId
        ? byPublicId.get(item.publicId)
        : undefined

    if (!ticket) {
      results.push({ key: item.key, publicId: null, outcome: "not_found" })
      continue
    }

    // The scan itself must have happened while scanning was open.
    const windowError = checkInWindowError(event, item.scannedAt)
    if (windowError) {
      results.push({
        key: item.key,
        publicId: ticket.publicId,
        outcome: windowError,
      })
      continue
    }

    if (ticket.status === "used") {
      results.push({
        key: item.key,
        publicId: ticket.publicId,
        outcome: "already_used",
        checkedInAt: ticket.checkedInAt?.toISOString() ?? null,
        byYou: ticket.checkedInBy?.toString() === actorId,
      })
      continue
    }

    if (ticket.status !== "active") {
      results.push({
        key: item.key,
        publicId: ticket.publicId,
        outcome: "not_valid",
        status: ticket.status,
      })
      continue
    }

    const updated =
      await Ticket.findOneAndUpdate(
        { _id: ticket._id, status: "active" },
        {
          $set: {
            status: "used",
            checkedInAt: item.scannedAt,
            checkedInBy: actor,
          },
        },
        { new: true },
      )
        .select("publicId checkedInAt")
        .lean()

    if (updated) {
      results.push({
        key: item.key,
        publicId: ticket.publicId,
        outcome: "checked_in",
        checkedInAt: updated.checkedInAt?.toISOString() ?? null,
      })
      continue
    }

    // Someone else scanned it a moment ago, or it changed meanwhile.
    const latest =
      await Ticket.findById(ticket._id)
        .select("status checkedInAt checkedInBy")
        .lean()

    results.push(
      latest?.status === "used"
        ? {
          key: item.key,
          publicId: ticket.publicId,
          outcome: "already_used",
          checkedInAt: latest.checkedInAt?.toISOString() ?? null,
          byYou: latest.checkedInBy?.toString() === actorId,
        }
        : {
          key: item.key,
          publicId: ticket.publicId,
          outcome: "not_valid",
          status: latest?.status ?? "unknown",
        },
    )
  }

  return results
}

/** Events a door phone can prepare for: on sale or just ended, soonest first. */
export async function listDoorEvents({
  promoterId,
  locale,
  now = new Date(),
}: {
  promoterId: string
  locale: Locale
  now?: Date
}) {
  await dbConnect()

  // Starting within 60 days and not over more than a day ago (multi-day
  // events included); the check-in window below decides the rest. Far-off
  // events are listed so the door can prepare and test; scanning itself
  // still only opens 12 hours before doors.
  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000)

  const events =
    await Event.find({
      promoterId,
      status: { $in: ["published", "completed"] },
      startsAt: {
        $lte: new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000),
      },
      $or: [
        { endsAt: { $gte: dayAgo } },
        { endsAt: null, startsAt: { $gte: dayAgo } },
      ],
    })
      .select(EVENT_FIELDS)
      .sort({ startsAt: 1 })
      .limit(30)
      .lean()

  const visible = events.filter((event) => {
    const { closesAt } = checkInWindow(event)
    return closesAt >= now
  })

  return Promise.all(
    visible.map(async (event) => ({
      ...describeEvent(event, locale),
      checkInOpen: checkInWindowError(event, now) === null,
      counts: await loadDoorCounts(event._id),
    })),
  )
}
