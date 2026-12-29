import type {
  NextRequest,
} from "next/server"
import {
  mapboxProximityFor,
} from "@/lib/mapboxProximity"
import {
  Ratelimit,
} from "@upstash/ratelimit"
import {
  Redis,
} from "@upstash/redis"

import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
import {
  retrieveMapboxLocation,
  suggestMapboxLocations,
} from "@/lib/mapboxGeocoding"

export const dynamic =
  "force-dynamic"

const locationSearchLimiter =
  new Ratelimit({
    redis:
      Redis.fromEnv(),

    limiter:
      Ratelimit.slidingWindow(
        30,
        "1 m",
      ),

    prefix:
      "mapbox-directory-location",
  })

function getClientIdentifier(
  request: NextRequest,
) {
  return (
    request.headers
      .get(
        "x-forwarded-for",
      )
      ?.split(",")[0]
      ?.trim() ??
    request.headers.get(
      "x-real-ip",
    ) ??
    "unknown"
  )
}

export async function GET(
  request: NextRequest,
) {
  const identifier =
    getClientIdentifier(
      request,
    )

  const rateLimit =
    await locationSearchLimiter.limit(
      identifier,
    )

  if (!rateLimit.success) {
    return apiError(
      "rate_limit_exceeded",
      429,
    )
  }

  const parameters =
    request.nextUrl
      .searchParams

  const query =
    parameters
      .get("q")
      ?.trim()

  const mapboxId =
    parameters
      .get("mapboxId")
      ?.trim()

  const sessionToken =
    parameters
      .get(
        "sessionToken",
      )
      ?.trim()

  const requestedLanguage =
    parameters.get(
      "language",
    )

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
    return apiError(
      "invalid_session_token",
      400,
    )
  }

  try {
    if (mapboxId) {
      if (
        mapboxId.length >
        500
      ) {
        return apiError(
          "invalid_mapbox_id",
          400,
        )
      }

      const location =
        await retrieveMapboxLocation({
          mapboxId,
          language,
          sessionToken,
        })

      if (!location) {
        return apiError(
          "location_not_found",
          404,
        )
      }

      return apiSuccess({
        location,
      })
    }

    if (
      !query ||
      query.length < 2 ||
      query.length > 100
    ) {
      return apiError(
        "invalid_search_query",
        400,
      )
    }

    const suggestions =
      await suggestMapboxLocations({
        query,
        language,
        sessionToken,
        limit: 5,
        // Near the person, not our server.
        proximity:
          mapboxProximityFor(
            request,
            request.nextUrl.searchParams.get("proximity"),
          ),
      })

    return apiSuccess({
      suggestions,
    })
  } catch (error) {
    console.error(
      "Mapbox directory location error:",
      error,
    )

    return apiError(
      "location_search_failed",
      502,
    )
  }
}