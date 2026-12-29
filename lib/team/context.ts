// lib/team/context.ts
//
// Which promoter account (team) the signed-in person is acting for
// (Cantina build list item 6). The website keeps the choice in a cookie,
// the app sends it in a header. Whatever is asked for, access is checked
// again on the server; an unknown or revoked team falls back to the
// person's own promoter account or their first team.

import "server-only"

import {
  cookies,
} from "next/headers"

import {
  resolveActingPromoter,
} from "@/lib/team/access"

export const TEAM_COOKIE =
  "tt_team"

export const TEAM_HEADER =
  "x-tickettock-team"

// strict (default): a team that was chosen but is no longer valid gives
// null, so changes never land on another team. Pages that only show
// things pass strict: false to fall back to the person's own view.
export async function getWebActingPromoter(
  userId: string,
  {
    strict = true,
  }: {
    strict?: boolean
  } = {},
) {
  const cookieStore =
    await cookies()

  return resolveActingPromoter({
    userId,
    requestedPromoterId:
      cookieStore.get(TEAM_COOKIE)
        ?.value ?? null,
    strict,
  })
}

export async function getMobileActingPromoter(
  request: Request,
  userId: string,
  {
    strict = true,
  }: {
    strict?: boolean
  } = {},
) {
  return resolveActingPromoter({
    userId,
    requestedPromoterId:
      request.headers.get(
        TEAM_HEADER,
      ),
    strict,
  })
}
