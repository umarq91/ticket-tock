import { cache } from "react"


const formatter = cache((timeZone: string) => new Intl.DateTimeFormat("sv-SE", {
  timeZone, year: "numeric", month: "2-digit", day: "2-digit",
}))

// A show belongs to the calendar day at its venue, even across midnight in CDMX.
export function marketDate(date: Date, timeZone: string) {
  return formatter(timeZone).format(date)
}

export function parseMarketDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(value + "T00:00:00Z")
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
    ? value : null
}
