import {
  mapboxProximityFor,
} from "@/lib/mapboxProximity"
import {
  NextRequest,
  NextResponse,
} from "next/server"

import {
  retrieveMapboxVenue,
  suggestMapboxVenues,
} from "@/lib/mapboxGeocoding"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"
import {
  getMobileActingPromoter,
} from "@/lib/team/context"
import {
  can,
} from "@/lib/team/permissions"

export const dynamic =
  "force-dynamic"

export const runtime =
  "nodejs"

function mobileError(
  code:
    string,
  status:
    number,
) {
  return NextResponse.json(
    {
      ok:
        false,

      error: {
        code,
      },
    },
    {
      status,

      headers:
        mobileCorsHeaders,
    },
  )
}

function mobileSuccess(
  data:
    unknown,
) {
  return NextResponse.json(
    {
      ok:
        true,

      data,
    },
    {
      status:
        200,

      headers:
        mobileCorsHeaders,
    },
  )
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function GET(
  request:
    NextRequest,
) {
  const authenticatedUser =
    await requireMobileUser(
      request,
    )

  if (!authenticatedUser) {
    return mobileError(
      "authentication_required",
      401,
    )
  }

  // Promoters, admins, and team members who may create events (Cantina
  // item 6).
  if (
    authenticatedUser.role !==
      "promoter" &&
    authenticatedUser.role !==
      "admin"
  ) {
    const acting =
      await getMobileActingPromoter(
        request,
        authenticatedUser.id,
      )

    if (
      !acting ||
      !can(
        acting.access,
        "events.create",
      )
    ) {
      return mobileError(
        "access_denied",
        403,
      )
    }
  }

  if (
    authenticatedUser.role ===
      "promoter" &&
    authenticatedUser
      .promoterStatus !==
      "approved"
  ) {
    return mobileError(
      "promoter_not_approved",
      403,
    )
  }

  const query =
    request.nextUrl
      .searchParams
      .get("q")
      ?.trim()

  const mapboxId =
    request.nextUrl
      .searchParams
      .get("mapboxId")
      ?.trim()

  const sessionToken =
    request.nextUrl
      .searchParams
      .get("sessionToken")
      ?.trim()

  const requestedLanguage =
    request.nextUrl
      .searchParams
      .get("language")

  const language =
    requestedLanguage ===
      "en"
      ? "en"
      : requestedLanguage ===
          "pt"
        ? "pt"
        : "es"

  if (
    !sessionToken ||
    sessionToken.length >
      100
  ) {
    return mobileError(
      "invalid_session_token",
      400,
    )
  }

  try {
    if (mapboxId) {
      const result =
        await retrieveMapboxVenue({
          mapboxId,

          language,

          sessionToken,
        })

      if (!result) {
        return mobileError(
          "venue_not_found",
          404,
        )
      }

      return mobileSuccess({
        result,
      })
    }

    if (
      !query ||
      query.length < 3 ||
      query.length > 256
    ) {
      return mobileError(
        "invalid_search_query",
        400,
      )
    }

    const suggestions =
      await suggestMapboxVenues({
        query,

        language,

        sessionToken,

        // Near the chosen city or the person, not our server.
        proximity:
          mapboxProximityFor(
            request,
            request.nextUrl.searchParams.get("proximity"),
          ),

        limit:
          5,
      })

    return mobileSuccess({
      suggestions,
    })
  } catch (error) {
    console.error(
      "Mobile Mapbox venue search error:",
      error,
    )

    return mobileError(
      "address_search_failed",
      502,
    )
  }
}