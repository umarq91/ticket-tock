// lib/events/authorizeEventManager.ts

import "server-only"

import {
  authorizeEventAccess,
} from "@/lib/team/access"
import type {
  TeamPermission,
} from "@/lib/team/permissions"

/**
 * Who may change an event: an active admin, the active promoter who owns
 * it, or a member of that promoter's team with `permission` (Cantina build
 * list item 6). Roles and memberships come from the database, so revoked
 * access applies immediately. Returns an error code, or null when allowed.
 */
export async function authorizeEventManager({
  userId,
  eventId,
  permission,
}: {
  userId: string
  eventId: string
  permission: TeamPermission
}): Promise<
  | {
    error: string
    status: number
  }
  | null
> {
  const result =
    await authorizeEventAccess({
      userId,
      eventId,
      permission,
    })

  return result.ok
    ? null
    : {
      error: result.error,
      status: result.status,
    }
}
