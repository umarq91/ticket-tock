// app/api/mapbox/search/route.ts

import type {
  NextRequest,
} from "next/server"

import {
  mapboxProximityFor,
} from "@/lib/mapboxProximity"
import {
  auth,
} from "@/auth"
import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
import {
  retrieveMapboxVenue,
  searchMapboxAddresses,
  suggestMapboxVenues,
} from "@/lib/mapboxGeocoding"
import {
  getWebActingPromoter,
} from "@/lib/team/context"
import {
  can,
} from "@/lib/team/permissions"

export async function GET(
  request: NextRequest,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return apiError(
      "authentication_required",
      401,
    )
  }

  // Promoters, admins, and team members who may create events (Cantina
  // item 6).
  if (
    session.user.role !==
    "promoter" &&
    session.user.role !== "admin"
  ) {
    const acting =
      await getWebActingPromoter(
        session.user.id,
      )

    if (
      !acting ||
      !can(
        acting.access,
        "events.create",
      )
    ) {
      return apiError(
        "access_denied",
        403,
      )
    }
  }

  const query =
    request.nextUrl.searchParams
      .get("q")
      ?.trim()

  const mapboxId =
    request.nextUrl.searchParams
      .get("mapboxId")
      ?.trim()

  const sessionToken =
    request.nextUrl.searchParams
      .get("sessionToken")
      ?.trim()

  const requestedLanguage =
    request.nextUrl.searchParams
      .get("language")

  const language =
    requestedLanguage === "en"
      ? "en"
      : requestedLanguage === "pt"
        ? "pt"
        : "es"

  if (
    !sessionToken ||
    sessionToken.length > 100
  ) {
    return apiError(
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
        return apiError(
          "venue_not_found",
          404,
        )
      }

      return apiSuccess({
        result,
      })
    }

    if (
      !query ||
      query.length < 3 ||
      query.length > 256
    ) {
      return apiError(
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
        limit: 5,
      })

    return apiSuccess({
      suggestions,
    })
  } catch (error) {
    console.error(
      "Mapbox venue search error:",
      error,
    )

    return apiError(
      "address_search_failed",
      502,
    )
  }
}