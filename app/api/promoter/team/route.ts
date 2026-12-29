// api/promoter/team
//
// The team of the promoter account the signed-in person acts for
// (Cantina build list item 6). GET: name, members and recent activity.
// PATCH { name }: rename. Both need "team.manage".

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
  getTeamOverview,
  renameTeam,
} from "@/lib/team/manage"
import {
  can,
} from "@/lib/team/permissions"
import {
  teamErrorResponse,
} from "@/lib/team/routeHelpers"

async function managerAccess() {
  const session =
    await auth()

  if (!session?.user?.id) {
    return {
      error: apiError(
        "authentication_required",
        401,
      ),
    } as const
  }

  const acting =
    await getWebActingPromoter(
      session.user.id,
    )

  if (
    !acting ||
    !can(
      acting.access,
      "team.manage",
    )
  ) {
    return {
      error: apiError(
        "team_permission_denied",
        403,
      ),
    } as const
  }

  return {
    access:
      acting.access,
  } as const
}

export async function GET() {
  const result =
    await managerAccess()

  if ("error" in result) {
    return result.error
  }

  try {
    return apiSuccess(
      await getTeamOverview(
        result.access,
      ),
    )
  } catch (error) {
    return teamErrorResponse(error)
  }
}

const renameSchema =
  z.object({
    name:
      z.string()
        .trim()
        .min(2)
        .max(80),
  })

export async function PATCH(
  request: Request,
) {
  const result =
    await managerAccess()

  if ("error" in result) {
    return result.error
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
    renameSchema.safeParse(body)

  if (!validation.success) {
    return apiError(
      "team_name_invalid",
      422,
    )
  }

  try {
    return apiSuccess({
      name:
        await renameTeam({
          access:
            result.access,
          name:
            validation.data.name,
        }),
    })
  } catch (error) {
    return teamErrorResponse(error)
  }
}
