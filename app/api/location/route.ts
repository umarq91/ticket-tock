import type {
  NextRequest,
} from "next/server"
import {
  NextResponse,
} from "next/server"

import {
  CITIES,
} from "@/lib/location/cities"
import type {
  UserLocation,
} from "@/types/user-location"

export const runtime =
  "nodejs"

const COOKIE_NAME =
  "tickettock_location"

interface MapboxFeature {
  properties?: {
    name?: string

    feature_type?: string

    context?: {
      country?: {
        name?: string

        country_code?: string
      }

      place?: {
        name?: string
      }
    }
  }
}

interface MapboxResponse {
  features?: MapboxFeature[]
}

function safelyDecodeHeader(
  value:
    | string
    | null,
) {
  if (!value) {
    return null
  }

  try {
    return decodeURIComponent(
      value,
    )
  } catch {
    return value
  }
}

function safelyParseCoordinate(
  value:
    | string
    | null,
  minimum: number,
  maximum: number,
) {
  if (!value) {
    return null
  }

  const coordinate =
    Number.parseFloat(
      value,
    )

  if (
    !Number.isFinite(
      coordinate,
    ) ||
    coordinate < minimum ||
    coordinate > maximum
  ) {
    return null
  }

  return coordinate
}

function readSavedLocation(
  request: NextRequest,
): UserLocation | null {
  const cookieValue =
    request.cookies.get(
      COOKIE_NAME,
    )?.value

  if (!cookieValue) {
    return null
  }

  try {
    return JSON.parse(
      decodeURIComponent(
        cookieValue,
      ),
    ) as UserLocation
  } catch {
    return null
  }
}

// Remembered for a year: a city the person picked stays until they change it.
function saveLocationCookie(
  response: NextResponse,
  location: UserLocation,
) {
  response.cookies.set({
    name: COOKIE_NAME,

    value:
      encodeURIComponent(
        JSON.stringify(
          location,
        ),
      ),

    httpOnly: true,

    secure:
      process.env
        .NODE_ENV ===
      "production",

    sameSite: "lax",

    path: "/",

    maxAge:
      60 * 60 * 24 * 365,
  })
}

function createLocationResponse(
  location: UserLocation,
) {
  return NextResponse.json({
    location,
  })
}

export async function GET(
  request: NextRequest,
) {
  const savedLocation =
    readSavedLocation(
      request,
    )

  if (savedLocation) {
    return createLocationResponse({
      ...savedLocation,
      source: "saved",
    })
  }

  const city =
    safelyDecodeHeader(
      request.headers.get(
        "x-vercel-ip-city",
      ),
    )

  const countryCode =
    request.headers
      .get(
        "x-vercel-ip-country",
      )
      ?.toUpperCase() ??
    null

  const latitude =
    safelyParseCoordinate(
      request.headers.get(
        "x-vercel-ip-latitude",
      ),
      -90,
      90,
    )

  const longitude =
    safelyParseCoordinate(
      request.headers.get(
        "x-vercel-ip-longitude",
      ),
      -180,
      180,
    )

  const hasCoordinates =
    latitude !== null &&
    longitude !== null

  if (
    city ||
    countryCode ||
    hasCoordinates
  ) {
    return createLocationResponse({
      city,
      country: null,
      countryCode,

      latitude:
        hasCoordinates
          ? latitude
          : null,

      longitude:
        hasCoordinates
          ? longitude
          : null,

      source: "ip",
    })
  }

  return createLocationResponse({
    city: null,
    country: null,
    countryCode: null,
    latitude: null,
    longitude: null,
    source: "unavailable",
  })
}

export async function POST(
  request: NextRequest,
) {
  let requestBody: unknown

  try {
    requestBody =
      await request.json()
  } catch {
    return NextResponse.json(
      {
        error:
          "invalid_json",
      },
      {
        status: 400,
      },
    )
  }

  if (
    !requestBody ||
    typeof requestBody !==
    "object"
  ) {
    return NextResponse.json(
      {
        error:
          "invalid_coordinates",
      },
      {
        status: 400,
      },
    )
  }

  const {
    latitude,
    longitude,
  } = requestBody as {
    latitude?: unknown
    longitude?: unknown
  }

  if (
    typeof latitude !==
    "number" ||
    typeof longitude !==
    "number" ||
    !Number.isFinite(
      latitude,
    ) ||
    !Number.isFinite(
      longitude,
    ) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return NextResponse.json(
      {
        error:
          "invalid_coordinates",
      },
      {
        status: 400,
      },
    )
  }

  const mapboxToken =
    process.env
      .MAPBOX_ACCESS_TOKEN

  if (!mapboxToken) {
    return NextResponse.json(
      {
        error:
          "mapbox_not_configured",
      },
      {
        status: 503,
      },
    )
  }

  const requestedLanguage =
    request.headers
      .get("accept-language")
      ?.toLowerCase()
      .startsWith("es")
      ? "es"
      : "en"

  const searchParameters =
    new URLSearchParams({
      longitude:
        longitude.toString(),

      latitude:
        latitude.toString(),

      types: "place",

      language:
        requestedLanguage,

      permanent: "false",

      access_token:
        mapboxToken,
    })

  try {
    const mapboxResponse =
      await fetch(
        `https://api.mapbox.com/search/geocode/v6/reverse?${searchParameters.toString()}`,
        {
          method: "GET",
          cache: "no-store",
        },
      )

    if (
      !mapboxResponse.ok
    ) {
      console.error(
        "Mapbox reverse geocoding failed:",
        mapboxResponse.status,
      )

      return NextResponse.json(
        {
          error:
            "location_lookup_failed",
        },
        {
          status: 502,
        },
      )
    }

    const mapboxData =
      (await mapboxResponse.json()) as
      MapboxResponse

    const feature =
      mapboxData.features?.[0]

    const properties =
      feature?.properties

    const city =
      properties?.name ??
      properties?.context
        ?.place?.name ??
      null

    const country =
      properties?.context
        ?.country?.name ??
      null

    const countryCode =
      properties?.context
        ?.country
        ?.country_code
        ?.toUpperCase() ??
      null

    if (!city) {
      return NextResponse.json(
        {
          error:
            "location_not_found",
        },
        {
          status: 404,
        },
      )
    }

    const location: UserLocation =
    {
      city,
      country,
      countryCode,
      latitude,
      longitude,
      source: "device",
    }

    const response =
      createLocationResponse(
        location,
      )

    saveLocationCookie(
      response,
      location,
    )

    return response
  } catch (error) {
    console.error(
      "Location lookup error:",
      error,
    )

    return NextResponse.json(
      {
        error:
          "location_lookup_failed",
      },
      {
        status: 500,
      },
    )
  }
}
// PUT: the person chose a city in the header's city picker.
//   { cityId }  a city from the popular list
//   { place }   a result from /api/location/search
export async function PUT(
  request: NextRequest,
) {
  let body: {
    cityId?: unknown
    place?: unknown
  }

  try {
    body =
      await request.json()
  } catch {
    return NextResponse.json(
      { error: "invalid_json" },
      { status: 400 },
    )
  }

  let location: UserLocation | null =
    null

  if (
    typeof body?.cityId ===
    "string"
  ) {
    const city =
      CITIES.find(
        (item) =>
          item.id ===
          body.cityId,
      )

    if (city) {
      location = {
        city: city.name,
        country: null,
        countryCode:
          city.countryCode,
        latitude:
          city.latitude,
        longitude:
          city.longitude,
        source: "saved",
      }
    }
  } else if (
    body?.place &&
    typeof body.place ===
    "object"
  ) {
    const place =
      body.place as Record<string, unknown>

    const text = (
      value: unknown,
      maximum: number,
    ) =>
      typeof value === "string" &&
      value.trim()
        ? value.trim().slice(0, maximum)
        : null

    const name =
      text(place.name, 80)

    const countryCode =
      text(place.countryCode, 2)
        ?.toUpperCase() ?? null

    const latitude =
      place.latitude

    const longitude =
      place.longitude

    if (
      name &&
      typeof latitude === "number" &&
      typeof longitude === "number" &&
      Number.isFinite(latitude) &&
      Number.isFinite(longitude) &&
      latitude >= -90 &&
      latitude <= 90 &&
      longitude >= -180 &&
      longitude <= 180 &&
      (countryCode === null ||
        /^[A-Z]{2}$/.test(countryCode))
    ) {
      location = {
        city: name,
        country:
          text(place.country, 60),
        countryCode,
        latitude,
        longitude,
        source: "saved",
      }
    }
  }

  if (!location) {
    return NextResponse.json(
      { error: "location_not_found" },
      { status: 400 },
    )
  }

  const response =
    createLocationResponse(
      location,
    )

  saveLocationCookie(
    response,
    location,
  )

  return response
}
