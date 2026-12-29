// lib/checkin/doorRules.ts
//
// Door control (California Cantina build list item 8): the rules behind
// the guest list, offline scanning and the live count. Pure functions, no
// database, so they are tested directly (npm run test:cantina-rules).

// Scanning opens 12 hours before doors (or the start) and closes 24 hours
// after the end, as the scanner routes have always done.
export const CHECK_IN_EARLY_HOURS = 12
export const CHECK_IN_LATE_HOURS = 24

const HOUR_MS = 60 * 60 * 1000

// An offline scan is accepted up to this long after it happened (a phone
// that was offline all night still syncs the next morning).
export const OFFLINE_SCAN_MAX_AGE_MS = 48 * HOUR_MS


// Most check-ins sent in one sync.
export const MAX_SYNC_ITEMS = 500

export interface CheckInWindowEvent {
  startsAt: Date
  endsAt?: Date | null
  doorsOpenAt?: Date | null
}

export function checkInWindow(event: CheckInWindowEvent) {
  return {
    opensAt: new Date(
      (event.doorsOpenAt ?? event.startsAt).getTime() -
        CHECK_IN_EARLY_HOURS * HOUR_MS,
    ),
    closesAt: new Date(
      (event.endsAt ?? event.startsAt).getTime() +
        CHECK_IN_LATE_HOURS * HOUR_MS,
    ),
  }
}

// null when scanning is open at `at`, otherwise the error code the
// scanner routes already use.
export function checkInWindowError(
  event: CheckInWindowEvent,
  at: Date,
): "check_in_not_open" | "check_in_closed" | null {
  const { opensAt, closesAt } = checkInWindow(event)

  if (at < opensAt) return "check_in_not_open"
  if (at > closesAt) return "check_in_closed"
  return null
}

// Ticket statuses shown on the door list. Only "active" gets in; "used" is
// already inside; "listed_for_resale" is shown so the door can explain.
export const DOOR_LIST_STATUSES = [
  "active",
  "used",
  "listed_for_resale",
] as const

export type DoorListStatus = (typeof DOOR_LIST_STATUSES)[number]

// Door staff without "customers.view" see "Juan P." instead of the full
// name, and no email: enough to match a face to a ticket.
export function doorDisplayName(
  fullName: string | null | undefined,
  showFullName: boolean,
) {
  const name = (fullName ?? "").trim().replace(/\s+/g, " ")

  if (!name) return null
  if (showFullName) return name

  const [first, ...rest] = name.split(" ")
  const last = rest.at(-1)

  return last ? `${first} ${last.charAt(0).toUpperCase()}.` : first
}

// Short code printed on the guest list and shown on the ticket, so the
// door can find a ticket by the last characters of its id.
export function shortTicketCode(publicId: string) {
  return publicId.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase()
}

// Lower-case, accents removed, for searching names at the door.
export function normalizeSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
}

export interface DoorCounts {
  // Valid tickets for the event (not refunded, cancelled or resold).
  sold: number
  // Already scanned in.
  checkedIn: number
  // Still expected at the door.
  toCome: number
}

export function doorCounts(
  statuses: readonly string[],
): DoorCounts {
  let sold = 0
  let checkedIn = 0

  for (const status of statuses) {
    if (status === "used") {
      sold += 1
      checkedIn += 1
    } else if (status === "active" || status === "listed_for_resale") {
      sold += 1
    }
  }

  return {
    sold,
    checkedIn,
    toCome: sold - checkedIn,
  }
}

export interface SyncItemInput {
  // sha-256 of the scanned QR (offline scan) …
  tokenHash?: unknown
  // … or the ticket id (picked from the guest list).
  publicId?: unknown
  // When the phone checked the person in (ISO string).
  scannedAt?: unknown
}

export interface SyncItem {
  key: string
  tokenHash: string | null
  publicId: string | null
  scannedAt: Date
}

const TOKEN_HASH_PATTERN = /^[a-f0-9]{64}$/
const PUBLIC_ID_PATTERN = /^[A-Za-z0-9_-]{6,64}$/

// Cleans a sync batch: known shapes only, once per ticket (earliest scan
// wins), scan times kept within [now - 48h, now]. A scan older than that
// or with no usable time counts as now.
export function normalizeSyncItems(
  items: readonly SyncItemInput[],
  now: Date,
): { items: SyncItem[]; rejected: number } {
  const byKey = new Map<string, SyncItem>()
  let rejected = 0

  for (const item of items.slice(0, MAX_SYNC_ITEMS)) {
    const tokenHash =
      typeof item?.tokenHash === "string" &&
      TOKEN_HASH_PATTERN.test(item.tokenHash.toLowerCase())
        ? item.tokenHash.toLowerCase()
        : null

    const publicId =
      !tokenHash &&
      typeof item?.publicId === "string" &&
      PUBLIC_ID_PATTERN.test(item.publicId)
        ? item.publicId
        : null

    if (!tokenHash && !publicId) {
      rejected += 1
      continue
    }

    const parsed =
      typeof item.scannedAt === "string"
        ? new Date(item.scannedAt)
        : null

    let scannedAt =
      parsed && !Number.isNaN(parsed.getTime()) ? parsed : now

    // A time in the future (a fast phone clock) counts as now.
    if (scannedAt.getTime() > now.getTime()) {
      scannedAt = now
    } else if (
      now.getTime() - scannedAt.getTime() >
      OFFLINE_SCAN_MAX_AGE_MS
    ) {
      scannedAt = now
    }

    const key = tokenHash ? `h:${tokenHash}` : `p:${publicId}`
    const existing = byKey.get(key)

    if (!existing || scannedAt < existing.scannedAt) {
      byKey.set(key, {
        key,
        tokenHash,
        publicId,
        scannedAt,
      })
    }
  }

  rejected += Math.max(0, items.length - MAX_SYNC_ITEMS)

  return {
    items: [...byKey.values()],
    rejected,
  }
}

// One line of the CSV backup list. Quotes every field and defuses
// spreadsheet formulas (a name starting with "=" stays text).
export function csvField(value: string | number | null | undefined) {
  let text = value === null || value === undefined ? "" : String(value)

  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`
  }

  return `"${text.replace(/"/g, '""')}"`
}
