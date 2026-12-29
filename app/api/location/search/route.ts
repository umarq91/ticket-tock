// GET /api/location/search?q=San%20Fran&lang=en — cities anywhere in the world
// for the header's city picker (website and app), as you type. Uses Mapbox
// forward geocoding (places only). Same queries are cached for a day.

import type {
  NextRequest,
} from "next/server"
import {
  NextResponse,
} from "next/server"

import type {
  PlaceResult,
} from "@/lib/location/cities"

export const runtime =
  "nodejs"


interface MapboxPlaceFeature {
  id?: string
  geometry?: {
    coordinates?: [number, number]
  }
  properties?: {
    mapbox_id?: string
    name?: string
    place_formatted?: string
    context?: {
      country?: {
        name?: string
        country_code?: string
      }
    }
  }
}

function pickLanguage(
  value: string | null,
) {
  const code =
    value
      ?.toLowerCase()
      .slice(0, 2)

  return code === "es" ||
    code === "pt"
    ? code
    : "en"
}

export async function GET(
  request: NextRequest,
) {
  const parameters =
    request.nextUrl.searchParams

  const query =
    (parameters.get("q") ?? "")
      .trim()
      .slice(0, 80)

  if (query.length < 2) {
    return NextResponse.json({
      places: [],
    })
  }

  const mapboxToken =
    process.env
      .MAPBOX_ACCESS_TOKEN

  if (!mapboxToken) {
    return NextResponse.json(
      { error: "location_search_unavailable" },
      { status: 503 },
    )
  }

  const searchParameters =
    new URLSearchParams({
      q: query,
      types: "place",
      autocomplete: "true",
      limit: "6",
      language:
        pickLanguage(
          parameters.get("lang") ??
            request.headers.get("accept-language"),
        ),
      permanent: "false",
      access_token:
        mapboxToken,
    })

  try {
    const mapboxResponse =
      await fetch(
        `https://api.mapbox.com/search/geocode/v6/forward?${searchParameters.toString()}`,
        {
          method: "GET",
          cache: "no-store",
        },
      )

    if (!mapboxResponse.ok) {
      console.error(
        "Mapbox place search failed:",
        mapboxResponse.status,
      )

      return NextResponse.json(
        { error: "location_search_failed" },
        { status: 502 },
      )
    }

    const data =
      (await mapboxResponse.json()) as {
        features?: MapboxPlaceFeature[]
      }

    const places: PlaceResult[] =
      (data.features ?? []).flatMap(
        (feature, index) => {
          const coordinates =
            feature.geometry
              ?.coordinates

          const name =
            feature.properties
              ?.name

          if (
            !name ||
            !coordinates ||
            !Number.isFinite(coordinates[0]) ||
            !Number.isFinite(coordinates[1])
          ) {
            return []
          }

          return [{
            id:
              feature.properties
                ?.mapbox_id ??
              feature.id ??
              `${name}-${index}`,
            name,
            description:
              feature.properties
                ?.place_formatted ??
              "",
            country:
              feature.properties
                ?.context?.country
                ?.name ?? null,
            countryCode:
              feature.properties
                ?.context?.country
                ?.country_code
                ?.toUpperCase() ??
              null,
            latitude:
              coordinates[1],
            longitude:
              coordinates[0],
          }]
        },
      )

    return NextResponse.json(
      { places },
      {
        headers: {
          "Cache-Control":
            "public, max-age=3600, s-maxage=86400",
        },
      },
    )
  } catch (error) {
    console.error(
      "Place search error:",
      error,
    )

    return NextResponse.json(
      { error: "location_search_failed" },
      { status: 500 },
    )
  }
}
