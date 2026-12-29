// api/promoter/team/members
//
// POST { email, name?, role, permissions? }: invite someone to the team
// (Cantina build list item 6). Needs "team.manage". Returns the invite
// link too, so it can be shared another way if the email doesn't arrive.

import {
  z,
} from "zod"

import {
  auth,
} from "@/auth"
import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
import {
  getWebActingPromoter,
} from "@/lib/team/context"
import {
  inviteTeamMember,
} from "@/lib/team/manage"
import {
  TEAM_PERMISSIONS,
  TEAM_ROLES,
} from "@/lib/team/permissions"
import {
  emailLocale,
  roleLabel,
  teamErrorResponse,
} from "@/lib/team/routeHelpers"

const inviteSchema =
  z.object({
    email:
      z.string()
        .trim()
        .email()
        .max(254),
    name:
      z.string()
        .trim()
        .max(120)
        .optional(),
    role:
      z.enum(TEAM_ROLES),
    permissions:
      z.array(
        z.enum(TEAM_PERMISSIONS),
      )
        .optional(),
  })

export async function POST(
  request: Request,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return apiError(
      "authentication_required",
      401,
    )
  }

  let body: unknown

  try {
    body = await request.json()
  } catch {
    return apiError(
      "invalid_json",
      400,
    )
  }

  const validation =
    inviteSchema.safeParse(body)

  if (!validation.success) {
    return apiError(
      "validation_failed",
      422,
    )
  }

  const acting =
    await getWebActingPromoter(
      session.user.id,
    )

  if (!acting) {
    return apiError(
      "team_permission_denied",
      403,
    )
  }

  try {
    const locale =
      await emailLocale()

    const invite =
      await inviteTeamMember({
        access:
          acting.access,
        email:
          validation.data.email,
        name:
          validation.data.name ??
          null,
        role:
          validation.data.role,
        permissions:
          validation.data.permissions,
        locale,
        roleLabel:
          await roleLabel(
            validation.data.role,
            locale,
          ),
      })

    return apiSuccess(
      invite,
      201,
    )
  } catch (error) {
    return teamErrorResponse(error)
  }
}
