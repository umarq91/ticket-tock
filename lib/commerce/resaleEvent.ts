import { createHash } from "node:crypto"

type Show = { eventName: string; venueName: string; city: string; startsAt: string }

// Use public show details only. Multiple resale offers can share one URL.
export function resaleEventPath(show: Show) {
  const parts = [show.eventName, show.venueName, show.city].map(value =>
    value.normalize("NFC").toLowerCase().trim().replace(/\s+/g, " "))
  const label = parts[0].normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-|-$/g, "") || "event"
  const key = createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 20)
  return `/resale/events/${label}-${Date.parse(show.startsAt)}-${key}`
}

export function resaleEventTime(slug: string) {
  const match = /^[a-z0-9-]{1,60}-(\d{13})-[a-f0-9]{20}$/.exec(slug)
  return match ? new Date(Number(match[1])) : null
}
