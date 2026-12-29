// lib/mapboxProximity.ts
//
// Where venue and city searches should look first. Mapbox's own "ip" option
// means the IP that calls Mapbox, which is our server (in the US), so
// users were shown venues in Washington. Instead, in this order:
// 1. the place the person chose ("lng,lat" sent by the app's city picker)
// 2. where their request comes from (Vercel's IP location headers)
// 3. Mexico City, TicketTock's home market

const MEXICO_CITY = "-99.1332,19.4326"

function validPoint(
  longitude: number,
  latitude: number,
) {
  return (
    Number.isFinite(longitude) &&
    Number.isFinite(latitude) &&
    Math.abs(longitude) <= 180 &&
    Math.abs(latitude) <= 90
  )
}

// "lng,lat" from the client, or null if it isn't a valid point.
export function parseProximity(
  value: string | null | undefined,
) {
  if (!value) {
    return null
  }

  const [longitude, latitude] =
    value.split(",").map(Number)

  return longitude !== undefined &&
    latitude !== undefined &&
    validPoint(longitude, latitude)
    ? `${longitude},${latitude}`
    : null
}

export function mapboxProximityFor(
  request: Request,
  requested?: string | null,
) {
  const chosen =
    parseProximity(requested)

  if (chosen) {
    return chosen
  }

  const latitude =
    Number(
      request.headers.get(
        "x-vercel-ip-latitude",
      ),
    )
  const longitude =
    Number(
      request.headers.get(
        "x-vercel-ip-longitude",
      ),
    )

  if (
    request.headers.has("x-vercel-ip-latitude") &&
    validPoint(longitude, latitude)
  ) {
    return `${longitude},${latitude}`
  }

  return MEXICO_CITY
}
