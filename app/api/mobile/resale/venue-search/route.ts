// app/api/mobile/resale/venue-search/route.ts — the app's "Sell a ticket from
// another app" form: venue search as the seller types, like Create event's,
// but for any signed-in seller (the Create event search is for promoters).
// ?q=…&sessionToken=… suggests venues in Mexico; ?mapboxId=…&sessionToken=…
// returns the chosen venue's name and city.

import { mapboxProximityFor } from "@/lib/mapboxProximity"
import { NextResponse } from "next/server"

import { EXTERNAL_RESALE_ENABLED } from "@/lib/features"
import { retrieveMapboxVenue, suggestMapboxVenues } from "@/lib/mapboxGeocoding"
import { mobileCorsHeaders, mobileOptionsResponse } from "@/lib/mobile-auth/cors"
import { requireMobileUser } from "@/lib/mobile-auth/require-mobile-user"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function OPTIONS() {
  return mobileOptionsResponse()
}

function respond(body: unknown, status: number) {
  return NextResponse.json(body, {
    status,
    headers: { ...mobileCorsHeaders, "Cache-Control": "no-store" },
  })
}

export async function GET(request: Request) {
  if (!EXTERNAL_RESALE_ENABLED) {
    return respond({ success: false, error: "not_found" }, 404)
  }

  const user = await requireMobileUser(request)

  if (!user) {
    return respond({ success: false, error: "authentication_required" }, 401)
  }

  const params = new URL(request.url).searchParams
  const query = params.get("q")?.trim()
  const mapboxId = params.get("mapboxId")?.trim()
  const sessionToken = params.get("sessionToken")?.trim()
  const requestedLanguage = params.get("language")
  const language = requestedLanguage === "en" ? "en" : requestedLanguage === "pt" ? "pt" : "es"

  if (!sessionToken || sessionToken.length > 100) {
    return respond({ success: false, error: "invalid_session_token" }, 400)
  }

  try {
    if (mapboxId) {
      if (mapboxId.length > 512) {
        return respond({ success: false, error: "venue_not_found" }, 404)
      }

      const venue = await retrieveMapboxVenue({ mapboxId, language, sessionToken })

      if (!venue) {
        return respond({ success: false, error: "venue_not_found" }, 404)
      }

      // Only what the form needs.
      return respond(
        {
          success: true,
          data: {
            venue: {
              name: venue.name,
              address: venue.address,
              city: venue.city,
              countryCode: venue.countryCode,
            },
          },
        },
        200,
      )
    }

    if (!query || query.length < 3 || query.length > 256) {
      return respond({ success: false, error: "invalid_search_query" }, 400)
    }

    const suggestions = await suggestMapboxVenues({
      query,
      language,
      sessionToken,
      // Other-app tickets are sold in Mexico for now.
      country: "mx",
      proximity: mapboxProximityFor(request, new URL(request.url).searchParams.get("proximity")),
      limit: 5,
    })

    return respond({ success: true, data: { suggestions } }, 200)
  } catch (error) {
    console.error("Seller venue search failed:", error)

    return respond({ success: false, error: "venue_search_failed" }, 502)
  }
}
