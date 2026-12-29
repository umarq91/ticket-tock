export type LocationSource =
  | "ip"
  | "device"
  | "saved"
  | "unavailable"

export interface UserLocation {
  city: string | null
  country: string | null
  countryCode:
    | string
    | null

  latitude:
    | number
    | null

  longitude:
    | number
    | null

  source:
    LocationSource
}