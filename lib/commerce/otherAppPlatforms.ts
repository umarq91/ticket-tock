// lib/commerce/otherAppPlatforms.ts — display names of the ticket apps a
// TockTrade "other app" ticket can come from (same list as the app's).

const PLATFORM_LABELS: Record<string, string> = {
  ticketmaster: "Ticketmaster",
  puntoticket: "Puntoticket",
  passline: "Passline",
  ticketplus: "Ticketplus",
  eventrid: "Eventrid",
}

export function otherAppPlatformName(platform: string | null | undefined, platformName: string | null | undefined) {
  if (platform === "other" || !platform) {
    return platformName?.trim() || ""
  }

  return PLATFORM_LABELS[platform] ?? platform
}

// Times that don't belong to an event (when an order was paid, for example)
// are shown in Mexico City time; the server itself runs on UTC.
export const OTHER_APP_TIME_ZONE = "America/Mexico_City"
