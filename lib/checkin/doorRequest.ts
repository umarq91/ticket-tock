// lib/checkin/doorRequest.ts
//
// Shared request handling for the door routes (Cantina item 8): who is
// asking, for which event, and may they scan it. Used by the app routes
// (/api/mobile/scanner/events/…) and the website routes
// (/api/promoter/check-in/events/…).

import "server-only"

import {
  loadDoorEvent,
} from "@/lib/checkin/doorList"
import {
  resolvePromoterAccess,
} from "@/lib/team/access"
import {
  can,
} from "@/lib/team/permissions"
import User from "@/models/User"

export type DoorLocale = "en" | "es-MX" | "pt-BR"

export function doorLocale(value: unknown): DoorLocale {
  return value === "en" || value === "pt-BR" ? value : "es-MX"
}

/**
 * The event, if `userId` may scan it: admin, the owner, or a team member
 * with checkin.scan. The promoter account must be approved, as for every
 * scan.
 */
export async function authorizeDoor({
  userId,
  eventId,
}: {
  userId: string
  eventId: string
}) {
  const loaded = await loadDoorEvent(eventId)

  if (!loaded.ok) {
    return {
      ok: false as const,
      error: loaded.error,
      status: loaded.error === "event_not_found"
        ? 404
        : loaded.error === "invalid_event_id"
          ? 400
          : 409,
    }
  }

  const access =
    await resolvePromoterAccess({
      userId,
      promoterId: loaded.event.promoterId.toString(),
    })

  if (!access || !can(access, "checkin.scan")) {
    return {
      ok: false as const,
      error: "event_access_denied",
      status: 403,
    }
  }

  if (!access.isAdmin) {
    const owner =
      await User.findById(loaded.event.promoterId)
        .select("promoterStatus")
        .lean()

    if (owner?.promoterStatus !== "approved") {
      return {
        ok: false as const,
        error: "promoter_not_approved",
        status: 403,
      }
    }
  }

  return {
    ok: true as const,
    event: loaded.event,
    access,
  }
}
