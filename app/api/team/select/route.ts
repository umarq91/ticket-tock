// api/team/select
//
// POST { promoterId }: choose which team (promoter account) to act for on
// the website (Cantina build list item 6). Only a team the person belongs
// to (or their own account) can be chosen.
//
// GET: { memberOfTeam } — whether this person works for someone else's team,
// so the top menu can offer "Team dashboard".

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
  PERSONAL_TEAM,
  listTeamsForUser,
} from "@/lib/team/access"
import {
  TEAM_COOKIE,
} from "@/lib/team/context"

// A promoter account id, or "personal" to act as oneself.
const selectSchema =
  z.object({
    promoterId:
      z.union([
        z.string()
          .regex(/^[a-f0-9]{24}$/),
        z.literal(PERSONAL_TEAM),
      ]),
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
    selectSchema.safeParse(body)

  if (!validation.success) {
    return apiError(
      "validation_failed",
      422,
    )
  }

  if (
    validation.data.promoterId ===
    PERSONAL_TEAM
  ) {
    const response =
      NextResponse.json({
        ok: true,
      })

    response.cookies.delete(
      TEAM_COOKIE,
    )

    return response
  }

  const teams =
    await listTeamsForUser(
      session.user.id,
    )

  if (
    !teams.some(
      (team) =>
        team.promoterId ===
        validation.data.promoterId,
    )
  ) {
    return apiError(
      "team_permission_denied",
      403,
    )
  }

  const response =
    NextResponse.json({
      ok: true,
    })

  response.cookies.set(
    TEAM_COOKIE,
    validation.data.promoterId,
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
}

export async function GET() {
  const session =
    await auth()

  if (!session?.user?.id) {
    return NextResponse.json({
      ok: true,
      data: {
        memberOfTeam: false,
      },
    })
  }

  const teams =
    await listTeamsForUser(
      session.user.id,
    )

  return NextResponse.json(
    {
      ok: true,
      data: {
        memberOfTeam:
          teams.some(
            (team) =>
              !team.isOwner,
          ),
      },
    },
    {
      headers: {
        "Cache-Control":
          "private, no-store",
      },
    },
  )
}
