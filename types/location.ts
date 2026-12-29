// types/location.ts

export interface GeoPoint {
  type: "Point"
  coordinates: [
    number,
    number,
  ]
}

export interface LocationSnapshot {
  venueName: string
  addressLine1: string
  addressLine2?: string | null
  city: string
  region?: string | null
  postalCode?: string | null
  country: string
  countryCode: string
  timezone: string
  mapboxId?: string | null
  geo: GeoPoint
}