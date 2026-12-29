// lib/team/manage.ts
//
// Inviting, changing and removing promoter team members (Cantina build
// list item 6). Used by the website and app routes; callers sign the
// person in and pass the access resolved for the team they act for.

import "server-only"

import {
  createHash,
  randomBytes,
} from "crypto"
import {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  sendTeamInviteEmail,
  type EmailLocale,
} from "@/lib/email"
import {
  logTeamActivity,
} from "@/lib/team/access"
import {
  ROLE_PRESETS,
  can,
  normalizePermissions,
  type PromoterAccess,
  type TeamPermission,
  type TeamRole,
} from "@/lib/team/permissions"
import PromoterTeam from "@/models/PromoterTeam"
import PromoterTeamActivity from "@/models/PromoterTeamActivity"
import PromoterTeamMember from "@/models/PromoterTeamMember"
import User from "@/models/User"
import { syncNotifications } from "@/lib/notifications/sync"

export const INVITE_LIFETIME_MS =
  14 * 24 * 60 * 60 * 1000

export class TeamError extends Error {
  constructor(
    public code: string,
    public status: number,
  ) {
    super(code)
  }
}

function hashToken(
  token: string,
) {
  return createHash("sha256")
    .update(token)
    .digest("hex")
}

function requireManager(
  access: PromoterAccess,
) {
  if (!can(access, "team.manage")) {
    throw new TeamError(
      "team_permission_denied",
      403,
    )
  }
}

// A member who manages the team can't hand out more than they have.
function checkGrantable(
  access: PromoterAccess,
  permissions: TeamPermission[],
) {
  if (
    access.isOwner ||
    access.isAdmin
  ) {
    return
  }

  if (
    permissions.some(
      (permission) =>
        !access.permissions.includes(
          permission,
        ),
    )
  ) {
    throw new TeamError(
      "team_permission_too_wide",
      403,
    )
  }
}

export async function getTeamName(
  promoterId: string,
) {
  await dbConnect()

  const [
    team,
    owner,
  ] = await Promise.all([
    PromoterTeam.findOne({
      ownerId: promoterId,
    })
      .select("name")
      .lean(),
    User.findById(promoterId)
      .select("name")
      .lean(),
  ])

  return (
    team?.name ??
    owner?.name ??
    ""
  )
}

export async function renameTeam({
  access,
  name,
}: {
  access: PromoterAccess
  name: string
}) {
  requireManager(access)

  const trimmed =
    name.trim()

  if (
    trimmed.length < 2 ||
    trimmed.length > 80
  ) {
    throw new TeamError(
      "team_name_invalid",
      422,
    )
  }

  await dbConnect()

  await PromoterTeam.updateOne(
    {
      ownerId:
        access.promoterId,
    },
    {
      $set: {
        name: trimmed,
      },
    },
    {
      upsert: true,
    },
  )

  await logTeamActivity({
    ownerId:
      access.promoterId,
    actorId:
      access.actorId,
    action:
      "team.renamed",
    detail:
      trimmed,
  })

  return trimmed
}

export interface TeamMemberView {
  id: string
  email: string
  name: string | null
  role: TeamRole
  permissions: TeamPermission[]
  status: "invited" | "active"
  inviteExpired: boolean
  acceptedAt: string | null
  createdAt: string
}

export async function getTeamOverview(
  access: PromoterAccess,
) {
  await dbConnect()

  const [
    name,
    members,
    activity,
  ] = await Promise.all([
    getTeamName(
      access.promoterId,
    ),

    PromoterTeamMember.find({
      ownerId:
        access.promoterId,
      status: {
        $in: [
          "invited",
          "active",
        ],
      },
    })
      .sort({
        createdAt: 1,
      })
      .lean(),

    PromoterTeamActivity.find({
      ownerId:
        access.promoterId,
    })
      .sort({
        createdAt: -1,
      })
      .limit(30)
      .lean(),
  ])

  // Names for members who accepted and for activity.
  const userIds = [
    ...members.flatMap(
      (member) =>
        member.userId
          ? [member.userId.toString()]
          : [],
    ),
    ...activity.map(
      (entry) =>
        entry.actorId.toString(),
    ),
  ]

  const users =
    await User.find({
      _id: {
        $in: [
          ...new Set(userIds),
        ],
      },
    })
      .select("name email")
      .lean()

  const userNames =
    new Map(
      users.map((user) => [
        user._id.toString(),
        user.name,
      ]),
    )

  const now =
    Date.now()

  return {
    name,

    members:
      members.map(
        (member): TeamMemberView => ({
          id:
            member._id.toString(),
          email:
            member.email,
          name:
            (member.userId
              ? userNames.get(
                member.userId.toString(),
              )
              : null) ??
            member.name,
          role:
            member.role,
          permissions:
            normalizePermissions(
              member.permissions,
            ),
          status:
            member.status === "active"
              ? "active"
              : "invited",
          inviteExpired:
            member.status === "invited" &&
            (member.inviteExpiresAt?.getTime() ?? 0) <
            now,
          acceptedAt:
            member.acceptedAt
              ?.toISOString() ??
            null,
          createdAt:
            member.createdAt.toISOString(),
        }),
      ),

    activity:
      activity.map((entry) => ({
        id:
          entry._id.toString(),
        actor:
          userNames.get(
            entry.actorId.toString(),
          ) ?? "",
        action:
          entry.action,
        detail:
          entry.detail,
        eventId:
          entry.eventId?.toString() ??
          null,
        createdAt:
          entry.createdAt.toISOString(),
      })),
  }
}

function inviteUrlFor(
  token: string,
) {
  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL ??
    ""
  ).replace(/\/+$/, "")

  return `${appUrl}/team/join?token=${token}`
}

async function issueInvite({
  access,
  memberId,
  email,
  locale,
  role,
  roleLabel,
}: {
  access: PromoterAccess
  memberId: Types.ObjectId
  email: string
  locale: EmailLocale
  role: TeamRole
  roleLabel: string
}) {
  const token =
    randomBytes(32)
      .toString("base64url")

  await PromoterTeamMember.updateOne(
    {
      _id: memberId,
    },
    {
      $set: {
        inviteTokenHash:
          hashToken(token),
        inviteExpiresAt:
          new Date(
            Date.now() +
            INVITE_LIFETIME_MS,
          ),
      },
    },
  )

  await syncNotifications("team_member", memberId)

  const inviteUrl =
    inviteUrlFor(token)

  const [
    inviter,
    teamName,
  ] = await Promise.all([
    User.findById(
      access.actorId,
    )
      .select("name")
      .lean(),
    getTeamName(
      access.promoterId,
    ),
  ])

  // The link is also returned, so the owner can share it another way
  // (WhatsApp) if the email doesn't arrive.
  let emailed = true

  try {
    const sent =
      await sendTeamInviteEmail({
        email,
        inviterName:
          inviter?.name ?? "",
        teamName,
        role,
        roleLabel,
        inviteUrl,
        locale,
      })

    emailed =
      sent !== false
  } catch (error) {
    emailed = false

    console.error(
      "Team invite email failed:",
      error instanceof Error
        ? error.message
        : error,
    )
  }

  return {
    inviteUrl,
    emailed,
  }
}

export async function inviteTeamMember({
  access,
  email,
  name,
  role,
  permissions,
  locale,
  roleLabel,
}: {
  access: PromoterAccess
  email: string
  name: string | null
  role: TeamRole
  permissions?: TeamPermission[]
  locale: EmailLocale
  roleLabel: string
}) {
  requireManager(access)

  const granted =
    normalizePermissions(
      permissions ??
      ROLE_PRESETS[role],
    )

  checkGrantable(
    access,
    granted,
  )

  const normalizedEmail =
    email.trim().toLowerCase()

  await dbConnect()

  const owner =
    await User.findById(
      access.promoterId,
    )
      .select("email")
      .lean()

  if (
    owner?.email.toLowerCase() ===
    normalizedEmail
  ) {
    throw new TeamError(
      "team_invite_owner",
      422,
    )
  }

  const existing =
    await PromoterTeamMember.findOne({
      ownerId:
        access.promoterId,
      email:
        normalizedEmail,
      status: {
        $in: [
          "invited",
          "active",
        ],
      },
    })
      .select("_id")
      .lean()

  if (existing) {
    throw new TeamError(
      "team_member_exists",
      409,
    )
  }

  let member

  try {
    member =
    await PromoterTeamMember.create({
      ownerId:
        access.promoterId,
      email:
        normalizedEmail,
      name:
        name?.trim() || null,
      role,
      permissions:
        granted,
      status:
        "invited",
      invitedBy:
        access.actorId,
    })
  } catch (error) {
    // Two invites to the same email at once: the unique index stops one.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      throw new TeamError(
        "team_member_exists",
        409,
      )
    }

    throw error
  }

  const invite =
    await issueInvite({
      access,
      memberId:
        member._id,
      email:
        normalizedEmail,
      locale,
      role,
      roleLabel,
    })

  await logTeamActivity({
    ownerId:
      access.promoterId,
    actorId:
      access.actorId,
    action:
      "team.invited",
    detail:
      `${normalizedEmail} (${role})`,
  })

  return {
    memberId:
      member._id.toString(),
    ...invite,
  }
}

async function findMember(
  access: PromoterAccess,
  memberId: string,
) {
  if (!Types.ObjectId.isValid(memberId)) {
    throw new TeamError(
      "team_member_not_found",
      404,
    )
  }

  await dbConnect()

  const member =
    await PromoterTeamMember.findOne({
      _id: memberId,
      ownerId:
        access.promoterId,
      status: {
        $in: [
          "invited",
          "active",
        ],
      },
    })

  if (!member) {
    throw new TeamError(
      "team_member_not_found",
      404,
    )
  }

  // Managers can't change their own access.
  if (
    member.userId?.toString() ===
    access.actorId
  ) {
    throw new TeamError(
      "team_cannot_change_self",
      403,
    )
  }

  // Nor change or remove someone who can do more than they can.
  checkGrantable(
    access,
    normalizePermissions(
      member.permissions,
    ),
  )

  return member
}

export async function updateTeamMember({
  access,
  memberId,
  role,
  permissions,
}: {
  access: PromoterAccess
  memberId: string
  role: TeamRole
  permissions: TeamPermission[]
}) {
  requireManager(access)

  const granted =
    normalizePermissions(
      permissions,
    )

  checkGrantable(
    access,
    granted,
  )

  const member =
    await findMember(
      access,
      memberId,
    )

  member.role = role
  member.permissions = granted

  await member.save()

  await logTeamActivity({
    ownerId:
      access.promoterId,
    actorId:
      access.actorId,
    action:
      "team.updated",
    detail:
      `${member.email} (${role}: ${granted.join(", ") || "-"})`,
  })
}

export async function removeTeamMember({
  access,
  memberId,
}: {
  access: PromoterAccess
  memberId: string
}) {
  requireManager(access)

  const member =
    await findMember(
      access,
      memberId,
    )

  member.status = "removed"
  member.live = false
  member.removedAt = new Date()
  member.inviteTokenHash = null

  await member.save()
  await syncNotifications("team_member", member._id)

  await logTeamActivity({
    ownerId:
      access.promoterId,
    actorId:
      access.actorId,
    action:
      "team.removed",
    detail:
      member.email,
  })
}

export async function resendTeamInvite({
  access,
  memberId,
  locale,
  roleLabelFor,
}: {
  access: PromoterAccess
  memberId: string
  locale: EmailLocale
  roleLabelFor: (
    role: TeamRole,
  ) => Promise<string>
}) {
  requireManager(access)

  const member =
    await findMember(
      access,
      memberId,
    )

  if (member.status !== "invited") {
    throw new TeamError(
      "team_member_already_joined",
      409,
    )
  }

  return issueInvite({
    access,
    memberId:
      member._id,
    email:
      member.email,
    locale,
    role:
      member.role,
    roleLabel:
      await roleLabelFor(
        member.role,
      ),
  })
}

/** The invite behind a link, for the join page. */
export async function findInvite(
  token: string,
) {
  if (!token || token.length > 200) {
    return null
  }

  await dbConnect()

  const member =
    await PromoterTeamMember.findOne({
      inviteTokenHash:
        hashToken(token),
      status: "invited",
    })
      .lean()

  if (
    !member ||
    (member.inviteExpiresAt?.getTime() ?? 0) <
    Date.now()
  ) {
    return null
  }

  return {
    memberId:
      member._id.toString(),
    promoterId:
      member.ownerId.toString(),
    email:
      member.email,
    role:
      member.role,
    teamName:
      await getTeamName(
        member.ownerId.toString(),
      ),
  }
}

/** Open invites sent to this email address, for the dashboard banner. */
export async function listPendingInvites(
  email: string,
) {
  await dbConnect()

  const invites =
    await PromoterTeamMember.find({
      email:
        email.trim().toLowerCase(),
      status: "invited",
      inviteExpiresAt: {
        $gt: new Date(),
      },
    })
      .select("ownerId role")
      .lean()

  return Promise.all(
    invites.map(async (invite) => ({
      memberId:
        invite._id.toString(),
      promoterId:
        invite.ownerId.toString(),
      role:
        invite.role,
      teamName:
        await getTeamName(
          invite.ownerId.toString(),
        ),
    })),
  )
}

/**
 * Accepts an invite for the signed-in person, found by its link (token)
 * or, from the dashboard banner, by its id. Their account email must be
 * verified and be the one the invite was sent to, so a forwarded link or
 * an unverified account can't be used by someone else.
 */
export async function acceptTeamInvite({
  token,
  memberId,
  userId,
}: {
  token?: string
  memberId?: string
  userId: string
}) {
  await dbConnect()

  const member =
    token
      ? await PromoterTeamMember.findOne({
        inviteTokenHash:
          hashToken(token),
        status: "invited",
      })
        .lean()
      : memberId &&
        Types.ObjectId.isValid(memberId)
        ? await PromoterTeamMember.findOne({
          _id: memberId,
          status: "invited",
        })
          .lean()
        : null

  if (
    !member ||
    (member.inviteExpiresAt?.getTime() ?? 0) <
    Date.now()
  ) {
    throw new TeamError(
      "team_invite_invalid",
      404,
    )
  }

  const promoterId =
    member.ownerId.toString()

  const user =
    await User.findById(userId)
      .select("email accountStatus emailVerified")
      .lean()

  if (
    !user ||
    user.accountStatus !== "active"
  ) {
    throw new TeamError(
      "access_denied",
      403,
    )
  }

  if (!user.emailVerified) {
    throw new TeamError(
      "team_invite_email_unverified",
      403,
    )
  }

  if (
    user.email.toLowerCase() !==
    member.email
  ) {
    throw new TeamError(
      "team_invite_email_mismatch",
      403,
    )
  }

  if (userId === promoterId) {
    throw new TeamError(
      "team_invite_owner",
      422,
    )
  }

  const result =
    await PromoterTeamMember.updateOne(
      {
        _id:
          member._id,
        status: "invited",
      },
      {
        $set: {
          userId,
          status: "active",
          acceptedAt:
            new Date(),
          inviteTokenHash: null,
          inviteExpiresAt: null,
        },
      },
    )

  if (result.modifiedCount === 0) {
    throw new TeamError(
      "team_invite_invalid",
      404,
    )
  }

  await syncNotifications("team_member", member._id)

  await logTeamActivity({
    ownerId:
      promoterId,
    actorId:
      userId,
    action:
      "team.joined",
    detail:
      member.email,
  })

  return {
    promoterId,
    teamName:
      await getTeamName(
        promoterId,
      ),
  }
}
