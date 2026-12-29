// lib/mapbox.ts

import "server-only"

interface GeocodeAddressInput {
  venueName?: string
  addressLine1: string
  addressLine2?: string
  city: string
  region?: string
  postalCode?: string
  country: string
  countryCode: string
  language?: "es" | "en"
}

interface MapboxFeature {
  id: string

  geometry: {
    type: "Point"
    coordinates: [
      number,
      number,
    ]
  }

  properties?: {
    full_address?: string
  }
}

interface MapboxResponse {
  type: "FeatureCollection"
  features: MapboxFeature[]
}

export interface GeocodedAddress {
  longitude: number
  latitude: number
  mapboxId: string

  formattedAddress:
    | string
    | null
}

export async function geocodeAddress({
  venueName,
  addressLine1,
  addressLine2,
  city,
  region,
  postalCode,
  country,
  countryCode,
  language = "es",
}: GeocodeAddressInput): Promise<GeocodedAddress> {
  const accessToken =
    process.env
      .MAPBOX_ACCESS_TOKEN

  if (!accessToken) {
    throw new Error(
      "MAPBOX_ACCESS_TOKEN is not configured",
    )
  }

  const addressParts = [
    venueName,
    addressLine1,
    addressLine2,
    city,
    region,
    postalCode,
    country,
  ].filter(Boolean)

  const query =
    addressParts.join(", ")

  const url =
    new URL(
      "https://api.mapbox.com/search/geocode/v6/forward",
    )

  url.searchParams.set(
    "q",
    query,
  )

  url.searchParams.set(
    "country",
    countryCode.toLowerCase(),
  )

  url.searchParams.set(
    "language",
    language,
  )

  url.searchParams.set(
    "limit",
    "1",
  )

  url.searchParams.set(
    "permanent",
    "false",
  )

  url.searchParams.set(
    "access_token",
    accessToken,
  )

  const response =
    await fetch(
      url,
      {
        method: "GET",
        headers: {
          Accept:
            "application/json",
        },
        cache: "no-store",
      },
    )

  if (!response.ok) {
    const responseText =
      await response.text()

    console.error(
      "Mapbox geocoding failed:",
      response.status,
      responseText,
    )

    throw new Error(
      "Address geocoding failed",
    )
  }

  const data =
    (await response.json()) as
      MapboxResponse

  const feature =
    data.features[0]

  if (
    !feature ||
    feature.geometry.type !==
      "Point"
  ) {
    throw new Error(
      "No matching address was found",
    )
  }

  const [
    longitude,
    latitude,
  ] =
    feature.geometry
      .coordinates

  if (
    !Number.isFinite(
      longitude,
    ) ||
    !Number.isFinite(
      latitude,
    )
  ) {
    throw new Error(
      "Mapbox returned invalid coordinates",
    )
  }

  return {
    longitude,
    latitude,
    mapboxId:
      feature.id,
    formattedAddress:
      feature.properties
        ?.full_address ??
      null,
  }
}