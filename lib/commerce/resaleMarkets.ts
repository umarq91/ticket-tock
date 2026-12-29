// Time zones, currencies and limits of the countries where Ticketmaster
// resale is open (OPEN_RESALE_MARKETS in resaleRules.ts). A listing uses the
// event country's currency, so the seller is paid in the currency the buyer
// paid.
//
// Pure (no database): shared by the website, the API and the tests.

import { OPEN_RESALE_MARKETS } from "@/lib/commerce/resaleRules"
import { toMinorUnits } from "@/lib/pricing/currencyUnits"
import type { CommerceCurrency } from "@/types/commerce"

export const RESALE_COUNTRIES: readonly string[] = Object.keys(OPEN_RESALE_MARKETS)

// The first zone is the default; the seller picks when there are several.
const TIME_ZONES: Record<string, readonly string[]> = {
  MX: [
    "America/Mexico_City",
    "America/Monterrey",
    "America/Merida",
    "America/Cancun",
    "America/Bahia_Banderas",
    "America/Mazatlan",
    "America/Hermosillo",
    "America/Chihuahua",
    "America/Ciudad_Juarez",
    "America/Matamoros",
    "America/Tijuana",
  ],
  US: [
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Phoenix",
    "America/Los_Angeles",
    "America/Anchorage",
    "Pacific/Honolulu",
  ],
  GB: ["Europe/London"],
  AT: ["Europe/Vienna"],
  BE: ["Europe/Brussels"],
  CY: ["Asia/Nicosia"],
  DE: ["Europe/Berlin"],
  EE: ["Europe/Tallinn"],
  ES: ["Europe/Madrid", "Atlantic/Canary"],
  FI: ["Europe/Helsinki"],
  FR: ["Europe/Paris"],
  GR: ["Europe/Athens"],
  HR: ["Europe/Zagreb"],
  IE: ["Europe/Dublin"],
  IT: ["Europe/Rome"],
  LT: ["Europe/Vilnius"],
  LU: ["Europe/Luxembourg"],
  LV: ["Europe/Riga"],
  MT: ["Europe/Malta"],
  NL: ["Europe/Amsterdam"],
  PT: ["Europe/Lisbon", "Atlantic/Madeira", "Atlantic/Azores"],
  SI: ["Europe/Ljubljana"],
  SK: ["Europe/Bratislava"],
}

// Only for old records: listings made before the time zone was stored were
// all in this one, so their event times still read correctly.
const LEGACY_TIME_ZONE = "America/Santiago"

// Countries where football tickets can't be resold. Great Britain: Criminal
// Justice and Public Order Act 1994, s.166.
export const RESALE_FOOTBALL_BAN_COUNTRIES: readonly string[] = ["GB"]

export function resaleCurrency(countryCode: string): CommerceCurrency | null {
  return OPEN_RESALE_MARKETS[countryCode.toUpperCase()] ?? null
}

export function resaleTimeZones(countryCode: string): readonly string[] {
  return TIME_ZONES[countryCode.toUpperCase()] ?? []
}

export function listingTimeZone(
  event: { timeZone?: string | null } | null | undefined,
) {
  return event?.timeZone || LEGACY_TIME_ZONE
}

// Stripe refuses very small card payments (10 MXN, or about 0.50 USD).
export function minimumResalePrice(currency: string) {
  return toMinorUnits(currency === "MXN" ? 20 : 1, currency)
}
