// api/team/accept
//
// POST { token } or { memberId }: the signed-in person joins the team that invited them
// (Cantina build list item 6). Their account email must match the invite.
// The team becomes the one they act for on the website.

import {
  NextResponse,
} from "next/server"
import {
  z,
} from "zod"

import {
  auth,
} from "@/auth"
import {
  apiError,
} from "@/lib/api/apiResponse"
import {
  TEAM_COOKIE,
} from "@/lib/team/context"
import {
  acceptTeamInvite,
} from "@/lib/team/manage"
import {
  teamErrorResponse,
} from "@/lib/team/routeHelpers"

// From the invite link (token) or the dashboard banner (memberId).
const acceptSchema =
  z.union([
    z.object({
      token:
        z.string()
          .min(10)
          .max(200),
    }),
    z.object({
      memberId:
        z.string()
          .regex(/^[a-f0-9]{24}$/),
    }),
  ])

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
    acceptSchema.safeParse(body)

  if (!validation.success) {
    return apiError(
      "team_invite_invalid",
      404,
    )
  }

  try {
    const joined =
      await acceptTeamInvite({
        ...validation.data,
        userId:
          session.user.id,
      })

    const response =
      NextResponse.json({
        ok: true,
        data: joined,
      })

    response.cookies.set(
      TEAM_COOKIE,
      joined.promoterId,
      {
        httpOnly: true,
        sameSite: "lax",
        secure:
          process.env.NODE_ENV ===
          "production",
        path: "/",
        maxAge:
          60 * 60 * 24 * 365,
      },
    )

    return response
  } catch (error) {
    return teamErrorResponse(error)
  }
}
