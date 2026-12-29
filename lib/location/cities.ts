// Cities offered in the header's city picker: Mexico, TicketTock's home
// market. Coordinates are city centres,
// used to sort events by distance. Keep in step with the app's
// src/lib/location/cities.ts.

export type CityCountryCode = "MX"

export interface PickerCity {
  id: string
  name: string
  countryCode: CityCountryCode
  latitude: number
  longitude: number
}

export const CITIES: PickerCity[] = [
  { id: "ciudad-de-mexico", name: "Ciudad de México", countryCode: "MX", latitude: 19.4326, longitude: -99.1332 },
  { id: "guadalajara", name: "Guadalajara", countryCode: "MX", latitude: 20.6597, longitude: -103.3496 },
  { id: "monterrey", name: "Monterrey", countryCode: "MX", latitude: 25.6866, longitude: -100.3161 },
  { id: "puebla", name: "Puebla", countryCode: "MX", latitude: 19.0414, longitude: -98.2063 },
  { id: "queretaro", name: "Querétaro", countryCode: "MX", latitude: 20.5888, longitude: -100.3899 },
  { id: "leon", name: "León", countryCode: "MX", latitude: 21.1250, longitude: -101.6860 },
  { id: "tijuana", name: "Tijuana", countryCode: "MX", latitude: 32.5149, longitude: -117.0382 },
  { id: "merida", name: "Mérida", countryCode: "MX", latitude: 20.9674, longitude: -89.5926 },
  { id: "cancun", name: "Cancún", countryCode: "MX", latitude: 21.1619, longitude: -86.8515 },
  { id: "toluca", name: "Toluca", countryCode: "MX", latitude: 19.2826, longitude: -99.6557 },
  { id: "san-luis-potosi", name: "San Luis Potosí", countryCode: "MX", latitude: 22.1565, longitude: -100.9855 },
  { id: "aguascalientes", name: "Aguascalientes", countryCode: "MX", latitude: 21.8853, longitude: -102.2916 },
  { id: "chihuahua", name: "Chihuahua", countryCode: "MX", latitude: 28.6353, longitude: -106.0889 },
  { id: "hermosillo", name: "Hermosillo", countryCode: "MX", latitude: 29.0730, longitude: -110.9559 },
  { id: "culiacan", name: "Culiacán", countryCode: "MX", latitude: 24.8091, longitude: -107.3940 },
  { id: "veracruz", name: "Veracruz", countryCode: "MX", latitude: 19.1738, longitude: -96.1342 },
  { id: "morelia", name: "Morelia", countryCode: "MX", latitude: 19.7060, longitude: -101.1950 },
  { id: "saltillo", name: "Saltillo", countryCode: "MX", latitude: 25.4232, longitude: -101.0053 },
  { id: "torreon", name: "Torreón", countryCode: "MX", latitude: 25.5428, longitude: -103.4068 },
  { id: "acapulco", name: "Acapulco", countryCode: "MX", latitude: 16.8531, longitude: -99.8237 },
]

export const DEFAULT_CITY = CITIES[0]

const COUNTRY_NAMES: Record<string, Record<CityCountryCode, string>> = {
  en: { MX: "Mexico" },
  es: { MX: "México" },
  pt: { MX: "México" },
}

export function countryName(countryCode: CityCountryCode, locale: string) {
  const names = COUNTRY_NAMES[locale.slice(0, 2)] ?? COUNTRY_NAMES.en
  return names[countryCode]
}

// Lowercase, no accents: "Viña" matches "vina", "Concepción" matches "concep".
export function normalizeCitySearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
}

export function searchCities(query: string, locale: string) {
  const q = normalizeCitySearch(query)
  if (!q) return CITIES
  return CITIES.filter((city) =>
    normalizeCitySearch(city.name).includes(q) ||
    normalizeCitySearch(countryName(city.countryCode, locale)).startsWith(q),
  )
}

// A city found by searching (GET /api/location/search), anywhere in the world.
export interface PlaceResult {
  id: string
  name: string
  // "California, United States"
  description: string
  country: string | null
  countryCode: string | null
  latitude: number
  longitude: number
}
