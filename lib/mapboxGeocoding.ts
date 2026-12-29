// lib/mapboxGeocoding.ts

import "server-only"

import tzLookup from "tz-lookup"

interface MapboxContextItem {
  name?: string
  country_code?: string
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

  properties: {
    mapbox_id?: string
    name?: string
    full_address?: string
    place_formatted?: string

    context?: {
      place?: MapboxContextItem
      locality?: MapboxContextItem
      district?: MapboxContextItem
      region?: MapboxContextItem
      postcode?: MapboxContextItem
      country?: MapboxContextItem
    }
  }
}

interface MapboxLocationSuggestionResponse {
  suggestions?: {
    mapbox_id: string
    name: string
    name_preferred?: string
    place_formatted?: string
    full_address?: string
  }[]
}

export interface MapboxLocationSuggestion {
  mapboxId: string
  name: string
  description: string
}

export interface NormalizedMapboxLocation {
  mapboxId: string
  label: string
  latitude: number
  longitude: number

  countryCode:
  | string
  | null
}

interface SuggestMapboxLocationsOptions {
  query: string
  language: string
  sessionToken: string
  limit?: number
  proximity?: string
}

interface RetrieveMapboxLocationOptions {
  mapboxId: string
  language: string
  sessionToken: string
}

interface MapboxResponse {
  features?: MapboxFeature[]
}

interface MapboxSearchBoxSuggestion {
  mapbox_id: string
  name: string
  name_preferred?: string
  address?: string
  full_address?: string
  place_formatted?: string
}

interface MapboxSuggestResponse {
  suggestions?:
  MapboxSearchBoxSuggestion[]
}

export interface MapboxVenueSuggestion {
  mapboxId: string
  name: string
  address: string
}

interface SuggestMapboxVenuesOptions {
  query: string
  language: string
  sessionToken: string
  proximity?: string
  limit?: number
  // ISO country codes, e.g. "cl", to keep results in those countries.
  country?: string
}

interface RetrieveMapboxVenueOptions {
  mapboxId: string
  language: string
  sessionToken: string
}

export interface NormalizedMapboxAddress {
  mapboxId: string
  address: string
  addressLine1: string
  city: string
  region: string | null
  postalCode: string | null
  country: string
  countryCode: string
  timezone: string
  name: string

  geo: {
    type: "Point"
    coordinates: [
      number,
      number,
    ]
  }
}

interface SearchMapboxAddressesOptions {
  query: string
  language: string
  permanent?: boolean
  autocomplete?: boolean
  limit?: number
}

function getMapboxToken() {
  const token =
    process.env
      .MAPBOX_ACCESS_TOKEN

  if (!token) {
    throw new Error(
      "MAPBOX_ACCESS_TOKEN is not configured.",
    )
  }

  return token
}

export async function suggestMapboxVenues({
  query,
  language,
  sessionToken,
  proximity = "ip",
  limit = 5,
  country,
}: SuggestMapboxVenuesOptions): Promise<
  MapboxVenueSuggestion[]
> {
  const parameters =
    new URLSearchParams({
      q: query,

      access_token:
        getMapboxToken(),

      language,

      session_token:
        sessionToken,

      proximity,

      limit:
        String(limit),

      types:
        "poi,address",
    })

  if (country) {
    parameters.set(
      "country",
      country,
    )
  }

  const response =
    await fetch(
      `https://api.mapbox.com/search/searchbox/v1/suggest?${parameters.toString()}`,
      {
        cache: "no-store",
      },
    )

  if (!response.ok) {
    throw new Error(
      `Mapbox suggestion request failed with status ${response.status}.`,
    )
  }

  const data =
    (await response.json()) as
    MapboxSuggestResponse

  return (
    data.suggestions ?? []
  ).map(
    (suggestion) => ({
      mapboxId:
        suggestion.mapbox_id,

      name:
        suggestion
          .name_preferred ??
        suggestion.name,

      address:
        suggestion
          .full_address ||
        [
          suggestion.address,
          suggestion
            .place_formatted,
        ]
          .filter(Boolean)
          .join(", ") ||
        suggestion.name,
    }),
  )
}

export async function retrieveMapboxVenue({
  mapboxId,
  language,
  sessionToken,
}: RetrieveMapboxVenueOptions): Promise<
  NormalizedMapboxAddress | null
> {
  const parameters =
    new URLSearchParams({
      access_token:
        getMapboxToken(),

      language,

      session_token:
        sessionToken,
    })

  const response =
    await fetch(
      `https://api.mapbox.com/search/searchbox/v1/retrieve/${encodeURIComponent(
        mapboxId,
      )}?${parameters.toString()}`,
      {
        cache: "no-store",
      },
    )

  if (!response.ok) {
    throw new Error(
      `Mapbox retrieve request failed with status ${response.status}.`,
    )
  }

  const data =
    (await response.json()) as
    MapboxResponse

  const feature =
    data.features?.[0]

  return feature
    ? normalizeFeature(
      feature,
    )
    : null
}

function normalizeFeature(
  feature: MapboxFeature,
): NormalizedMapboxAddress | null {
  const properties =
    feature.properties

  const context =
    properties.context

  const [
    longitude,
    latitude,
  ] = feature.geometry.coordinates

  const city =
    context?.place?.name ??
    context?.locality?.name ??
    context?.district?.name

  const country =
    context?.country?.name

  const countryCode =
    context?.country
      ?.country_code

  const addressLine1 =
    properties.name

  const address =
    properties.full_address ??
    [
      addressLine1,
      properties.place_formatted,
    ]
      .filter(Boolean)
      .join(", ")

  if (
    !address ||
    !addressLine1 ||
    !city ||
    !country ||
    !countryCode ||
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude)
  ) {
    return null
  }

  let timezone =
    "America/Mexico_City"


  try {
    timezone =
      tzLookup(
        latitude,
        longitude,
      )
  } catch { }

  return {

    name:
      addressLine1,

    mapboxId:
      properties.mapbox_id ??
      feature.id,

    address,
    addressLine1,

    city,

    region:
      context?.region?.name ??
      null,

    postalCode:
      context?.postcode?.name ??
      null,

    country,

    countryCode:
      countryCode.toUpperCase(),

    timezone,

    geo: {
      type: "Point",

      coordinates: [
        longitude,
        latitude,
      ],
    },
  }
}

export async function searchMapboxAddresses({
  query,
  language,
  permanent = false,
  autocomplete = true,
  limit = 5,
}: SearchMapboxAddressesOptions) {
  const parameters =
    new URLSearchParams({
      q: query,
      access_token:
        getMapboxToken(),
      language,
      limit:
        String(limit),
      autocomplete:
        String(autocomplete),
      permanent:
        String(permanent),
      types:
        "address,street",
    })

  const response =
    await fetch(
      `https://api.mapbox.com/search/geocode/v6/forward?${parameters.toString()}`,
      {
        cache: "no-store",
      },
    )

  if (!response.ok) {
    throw new Error(
      `Mapbox request failed with status ${response.status}.`,
    )
  }

  const data =
    (await response.json()) as
    MapboxResponse

  return (
    data.features ?? []
  )
    .map(normalizeFeature)
    .filter(
      (
        result,
      ): result is NormalizedMapboxAddress =>
        result !== null,
    )
}

export async function suggestMapboxLocations({
  query,
  language,
  sessionToken,
  limit = 5,
  proximity = "ip",
}: SuggestMapboxLocationsOptions): Promise<
  MapboxLocationSuggestion[]
> {
  const parameters =
    new URLSearchParams({
      q:
        query,

      access_token:
        getMapboxToken(),

      language,

      session_token:
        sessionToken,

      // "lng,lat" (lib/mapboxProximity.ts). "ip" would mean our
      // server's location.
      proximity,

      limit:
        String(limit),

      types:
        "country,region,place,city",
    })

  const response =
    await fetch(
      `https://api.mapbox.com/search/searchbox/v1/suggest?${parameters.toString()}`,
      {
        cache:
          "no-store",
      },
    )

  if (!response.ok) {
    throw new Error(
      `Mapbox location suggestion request failed with status ${response.status}.`,
    )
  }

  const data =
    (await response.json()) as
    MapboxLocationSuggestionResponse

  return (
    data.suggestions ?? []
  ).map(
    (suggestion) => ({
      mapboxId:
        suggestion.mapbox_id,

      name:
        suggestion
          .name_preferred ??
        suggestion.name,

      description:
        suggestion
          .place_formatted ??
        suggestion
          .full_address ??
        suggestion.name,
    }),
  )
}

export async function retrieveMapboxLocation({
  mapboxId,
  language,
  sessionToken,
}: RetrieveMapboxLocationOptions): Promise<
  NormalizedMapboxLocation | null
> {
  const parameters =
    new URLSearchParams({
      access_token:
        getMapboxToken(),

      language,

      session_token:
        sessionToken,
    })

  const response =
    await fetch(
      `https://api.mapbox.com/search/searchbox/v1/retrieve/${encodeURIComponent(
        mapboxId,
      )}?${parameters.toString()}`,
      {
        cache:
          "no-store",
      },
    )

  if (!response.ok) {
    throw new Error(
      `Mapbox location retrieval failed with status ${response.status}.`,
    )
  }

  const data =
    (await response.json()) as
    MapboxResponse

  const feature =
    data.features?.[0]

  if (!feature) {
    return null
  }

  const [
    longitude,
    latitude,
  ] =
    feature.geometry
      .coordinates

  if (
    !Number.isFinite(
      latitude,
    ) ||
    !Number.isFinite(
      longitude,
    )
  ) {
    return null
  }

  const properties =
    feature.properties

  const name =
    properties.name

  const label =
    properties
      .full_address ??
    [
      name,

      properties
        .place_formatted,
    ]
      .filter(Boolean)
      .join(", ")

  if (
    !name ||
    !label
  ) {
    return null
  }

  return {
    mapboxId:
      properties.mapbox_id ??
      feature.id,

    label,

    latitude,
    longitude,

    countryCode:
      properties.context
        ?.country
        ?.country_code
        ?.toUpperCase() ??
      null,
  }
}