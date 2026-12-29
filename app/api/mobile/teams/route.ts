// api/mobile/teams
//
// The teams (promoter accounts) the signed-in person can act for, for the
// app's team switcher (Cantina build list item 6). The app sends the chosen
// promoterId back in the x-tickettock-team header.

import {
  NextResponse,
} from "next/server"

import {
  listTeamsForUser,
} from "@/lib/team/access"
import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"
import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function GET(
  request: Request,
) {
  const user =
    await requireMobileUser(request)

  if (!user) {
    return NextResponse.json(
      {
        ok: false,
        error: "authentication_required",
      },
      {
        status: 401,
        headers: mobileCorsHeaders,
      },
    )
  }

  const teams =
    await listTeamsForUser(user.id)

  return NextResponse.json(
    {
      ok: true,
      teams,
    },
    {
      headers: mobileCorsHeaders,
    },
  )
}
