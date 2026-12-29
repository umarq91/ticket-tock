// lib/team/access.ts
//
// Server-side checks for promoter teams (Cantina build list item 6).
// Every route that touches a promoter's events asks here, so the owner,
// admins and team members are all handled the same way. Roles and
// memberships are read from the database on every call, so removing
// someone takes effect at once.

import "server-only"

import {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  TEAM_PERMISSIONS,
  normalizePermissions,
  ownerAccess,
  can,
  type PromoterAccess,
  type TeamPermission,
  type TeamRole,
} from "@/lib/team/permissions"
import Event from "@/models/Event"
import PromoterTeam from "@/models/PromoterTeam"
import PromoterTeamActivity from "@/models/PromoterTeamActivity"
import PromoterTeamMember from "@/models/PromoterTeamMember"
import User from "@/models/User"

export interface AccessDenied {
  ok: false
  error: string
  status: number
}

/**
 * What `userId` may do for the promoter account `promoterId`, or null when
 * nothing. The owner (an active promoter) and active admins may do
 * everything; an active team member gets their own permissions.
 */
export async function resolvePromoterAccess({
  userId,
  promoterId,
}: {
  userId: string
  promoterId: string
}): Promise<PromoterAccess | null> {
  if (
    !Types.ObjectId.isValid(userId) ||
    !Types.ObjectId.isValid(promoterId)
  ) {
    return null
  }

  await dbConnect()

  const user =
    await User.findById(userId)
      .select("role accountStatus")
      .lean()

  if (
    !user ||
    user.accountStatus !== "active"
  ) {
    return null
  }

  if (user.role === "admin") {
    return {
      actorId: userId,
      promoterId,
      isOwner:
        promoterId === userId,
      isAdmin: true,
      permissions: [
        ...TEAM_PERMISSIONS,
      ],
    }
  }

  if (promoterId === userId) {
    return user.role === "promoter"
      ? ownerAccess(userId)
      : null
  }

  const [
    member,
    owner,
  ] = await Promise.all([
    PromoterTeamMember.findOne({
      ownerId: promoterId,
      userId,
      status: "active",
    })
      .select("permissions")
      .lean(),

    User.findById(promoterId)
      .select("role accountStatus")
      .lean(),
  ])

  // The owner must still be an active promoter for the team to work.
  if (
    !member ||
    !owner ||
    owner.role !== "promoter" ||
    owner.accountStatus !== "active"
  ) {
    return null
  }

  return {
    actorId: userId,
    promoterId,
    isOwner: false,
    isAdmin: false,
    permissions:
      normalizePermissions(
        member.permissions,
      ),
  }
}

/**
 * May `userId` do `permission` on this event? Loads the event's owner and
 * resolves the person's access to that promoter account.
 */
export async function authorizeEventAccess({
  userId,
  eventId,
  permission,
}: {
  userId: string
  eventId: string
  permission: TeamPermission
}): Promise<
  | {
    ok: true
    access: PromoterAccess
    promoterId: string
  }
  | AccessDenied
> {
  if (!Types.ObjectId.isValid(eventId)) {
    return {
      ok: false,
      error: "invalid_event_id",
      status: 400,
    }
  }

  await dbConnect()

  const event =
    await Event.findById(eventId)
      .select("promoterId")
      .lean()

  if (!event) {
    return {
      ok: false,
      error: "event_not_found",
      status: 404,
    }
  }

  const promoterId =
    event.promoterId.toString()

  const access =
    await resolvePromoterAccess({
      userId,
      promoterId,
    })

  if (!access) {
    return {
      ok: false,
      error: "event_access_denied",
      status: 403,
    }
  }

  if (!can(access, permission)) {
    return {
      ok: false,
      error: "team_permission_denied",
      status: 403,
    }
  }

  return {
    ok: true,
    access,
    promoterId,
  }
}

export interface TeamChoice {
  promoterId: string
  name: string
  isOwner: boolean
  role: TeamRole | "owner"
  permissions: TeamPermission[]
}

/**
 * Promoter accounts this person can act for: their own (if they are a
 * promoter) and every team they are an active member of.
 */
export async function listTeamsForUser(
  userId: string,
): Promise<TeamChoice[]> {
  if (!Types.ObjectId.isValid(userId)) {
    return []
  }

  await dbConnect()

  const [
    user,
    memberships,
  ] = await Promise.all([
    User.findById(userId)
      .select("role accountStatus name")
      .lean(),

    PromoterTeamMember.find({
      userId,
      status: "active",
    })
      .select("ownerId role permissions")
      .lean(),
  ])

  if (
    !user ||
    user.accountStatus !== "active"
  ) {
    return []
  }

  const ownerIds = [
    ...(user.role === "promoter"
      ? [userId]
      : []),
    ...memberships.map(
      (membership) =>
        membership.ownerId.toString(),
    ),
  ]

  const [
    teams,
    owners,
  ] = await Promise.all([
    PromoterTeam.find({
      ownerId: {
        $in: ownerIds,
      },
    })
      .select("ownerId name")
      .lean(),

    User.find({
      _id: {
        $in: ownerIds,
      },
      role: "promoter",
      accountStatus: "active",
    })
      .select("name")
      .lean(),
  ])

  const nameByOwner =
    new Map(
      teams.map((team) => [
        team.ownerId.toString(),
        team.name,
      ]),
    )

  const ownerNames =
    new Map(
      owners.map((owner) => [
        owner._id.toString(),
        owner.name,
      ]),
    )

  const choices: TeamChoice[] = []

  if (user.role === "promoter") {
    choices.push({
      promoterId: userId,
      name:
        nameByOwner.get(userId) ??
        user.name,
      isOwner: true,
      role: "owner",
      permissions: [
        ...TEAM_PERMISSIONS,
      ],
    })
  }

  for (const membership of memberships) {
    const ownerId =
      membership.ownerId.toString()

    // Skip teams whose owner is no longer an active promoter.
    if (!ownerNames.has(ownerId)) {
      continue
    }

    choices.push({
      promoterId: ownerId,
      name:
        nameByOwner.get(ownerId) ??
        ownerNames.get(ownerId) ??
        "",
      isOwner: false,
      role: membership.role,
      permissions:
        normalizePermissions(
          membership.permissions,
        ),
    })
  }

  return choices
}

// Chosen to act as oneself (customer dashboard, admin's own events).
export const PERSONAL_TEAM =
  "personal"

/**
 * The promoter account to act for.
 * - A team was asked for (cookie / header): that team, if the person is
 *   still on it. If not, null when `strict` (changes must not land on a
 *   different team), else their own account as below.
 * - Nothing asked for, or "personal": their own promoter account, or an
 *   admin acting for themselves; otherwise null (a customer's own view).
 */
export async function resolveActingPromoter({
  userId,
  requestedPromoterId,
  strict = true,
}: {
  userId: string
  requestedPromoterId?: string | null
  strict?: boolean
}): Promise<{
  access: PromoterAccess
  teams: TeamChoice[]
} | null> {
  const teams =
    await listTeamsForUser(userId)

  const requested =
    requestedPromoterId &&
    requestedPromoterId !==
      PERSONAL_TEAM
      ? requestedPromoterId
      : null

  if (requested) {
    const choice =
      teams.find(
        (team) =>
          team.promoterId ===
          requested,
      )

    if (choice) {
      const access =
        await resolvePromoterAccess({
          userId,
          promoterId:
            choice.promoterId,
        })

      return access
        ? {
          access,
          teams,
        }
        : null
    }

    if (strict) {
      return null
    }
  }

  // Their own account: a promoter's own team, or an admin as themselves
  // (resolvePromoterAccess returns null for anyone else).
  const access =
    await resolvePromoterAccess({
      userId,
      promoterId: userId,
    })

  return access
    ? {
      access,
      teams,
    }
    : null
}

/** Records who did what on a promoter account. Never throws. */
export async function logTeamActivity({
  ownerId,
  actorId,
  action,
  eventId = null,
  detail = null,
}: {
  ownerId: string
  actorId: string
  action: string
  eventId?: string | null
  detail?: string | null
}) {
  try {
    await dbConnect()

    await PromoterTeamActivity.create({
      ownerId,
      actorId,
      action,
      eventId,
      detail:
        detail?.slice(0, 300) ??
        null,
    })
  } catch (error) {
    console.error(
      "Team activity log failed:",
      error instanceof Error
        ? error.message
        : error,
    )
  }
}
