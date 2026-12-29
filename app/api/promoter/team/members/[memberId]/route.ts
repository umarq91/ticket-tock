// api/promoter/team/members/[memberId]
//
// PATCH { role, permissions }: change what a member may do.
// PATCH { resend: true }: send a new invite link.
// DELETE: remove them from the team (takes effect at once).
// All need "team.manage" (Cantina build list item 6).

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
  removeTeamMember,
  resendTeamInvite,
  updateTeamMember,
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

interface RouteProps {
  params: Promise<{
    memberId: string
  }>
}

const updateSchema =
  z.union([
    z.object({
      resend:
        z.literal(true),
    }),
    z.object({
      role:
        z.enum(TEAM_ROLES),
      permissions:
        z.array(
          z.enum(TEAM_PERMISSIONS),
        ),
    }),
  ])

async function actingAccess() {
  const session =
    await auth()

  if (!session?.user?.id) {
    return null
  }

  return getWebActingPromoter(
    session.user.id,
  )
}

export async function PATCH(
  request: Request,
  {
    params,
  }: RouteProps,
) {
  const acting =
    await actingAccess()

  if (!acting) {
    return apiError(
      "team_permission_denied",
      403,
    )
  }

  const {
    memberId,
  } = await params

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
    updateSchema.safeParse(body)

  if (!validation.success) {
    return apiError(
      "validation_failed",
      422,
    )
  }

  try {
    if ("resend" in validation.data) {
      const locale =
        await emailLocale()

      return apiSuccess(
        await resendTeamInvite({
          access:
            acting.access,
          memberId,
          locale,
          roleLabelFor:
            (role) =>
              roleLabel(
                role,
                locale,
              ),
        }),
      )
    }

    await updateTeamMember({
      access:
        acting.access,
      memberId,
      role:
        validation.data.role,
      permissions:
        validation.data.permissions,
    })

    return apiSuccess({
      updated: true,
    })
  } catch (error) {
    return teamErrorResponse(error)
  }
}

export async function DELETE(
  _request: Request,
  {
    params,
  }: RouteProps,
) {
  const acting =
    await actingAccess()

  if (!acting) {
    return apiError(
      "team_permission_denied",
      403,
    )
  }

  const {
    memberId,
  } = await params

  try {
    await removeTeamMember({
      access:
        acting.access,
      memberId,
    })

    return apiSuccess({
      removed: true,
    })
  } catch (error) {
    return teamErrorResponse(error)
  }
}
