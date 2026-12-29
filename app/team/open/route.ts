// team/open
//
// "Team dashboard" in the top menu (Cantina build list item 6): a team member
// who isn't a promoter themselves goes straight to the team they work for,
// even after switching to "My account". It picks the team they last chose if
// it's still valid, else their first team, then opens /dashboard.
//
// Only a real click switches: link prefetches and the router's RSC requests
// get a plain answer, so the browser then loads this address normally.

import {
  NextResponse,
  type NextRequest,
} from "next/server"

import {
  auth,
} from "@/auth"
import {
  listTeamsForUser,
} from "@/lib/team/access"
import {
  TEAM_COOKIE,
} from "@/lib/team/context"

export const dynamic =
  "force-dynamic"

export async function GET(
  request: NextRequest,
) {
  if (
    request.headers.get("rsc") ||
    request.headers.get("next-router-prefetch") ||
    request.headers.get("purpose") === "prefetch"
  ) {
    return new NextResponse(null, {
      status: 204,
    })
  }

  const dashboardUrl =
    new URL("/dashboard", request.url)

  const session =
    await auth()

  if (!session?.user?.id) {
    return NextResponse.redirect(
      new URL("/signin?callbackUrl=%2Fteam%2Fopen", request.url),
    )
  }

  const teams =
    (await listTeamsForUser(
      session.user.id,
    )).filter(
      (team) =>
        !team.isOwner,
    )

  const response =
    NextResponse.redirect(
      dashboardUrl,
    )

  if (teams.length === 0) {
    return response
  }

  const current =
    request.cookies.get(TEAM_COOKIE)
      ?.value

  const promoterId =
    teams.some(
      (team) =>
        team.promoterId === current,
    )
      ? current!
      : teams[0].promoterId

  response.cookies.set(
    TEAM_COOKIE,
    promoterId,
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
