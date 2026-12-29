// Product routes, not authentication. Historical order/refund/check-in,
// webhook, settlement and support endpoints deliberately remain available.
const matches = (pathname: string, prefix: string) =>
  pathname === prefix || pathname.startsWith(prefix + "/")

export function isHiddenPrimaryPage(pathname: string) {
  return [
    "/events",
    "/para-productores",
    "/dashboard/events",
    "/dashboard/venues",
    "/dashboard/team",
    "/team",
  ].some(prefix => matches(pathname, prefix))
}

export function isDisabledPrimaryApi(pathname: string, method: string) {
  // Keep existing checkout status/return endpoints for already-paid orders.
  if (matches(pathname, "/api/mobile/events") ||
      matches(pathname, "/api/mobile/checkout") ||
      ["/api/checkout", "/api/checkout/session", "/api/checkout/reserve"].includes(pathname) ||
      matches(pathname, "/api/promoter-leads")) return true

  if (matches(pathname, "/api/promoter/team") ||
      matches(pathname, "/api/mobile/teams") ||
      matches(pathname, "/api/team") ||
      matches(pathname, "/api/mobile/promoter/venues") ||
      matches(pathname, "/api/promoter/venues")) return true

  if (matches(pathname, "/api/promoter/events") ||
      matches(pathname, "/api/mobile/promoter/events")) {
    // Existing event cancellations remain possible for historical customers.
    return !pathname.endsWith("/cancel")
  }

  // No new legacy TicketTock-issued resale. Existing listings may withdraw.
  if (matches(pathname, "/api/resale/listings") ||
      matches(pathname, "/api/mobile/resale/listings")) {
    return method !== "DELETE"
  }
  return matches(pathname, "/api/resale/checkout") ||
    matches(pathname, "/api/mobile/resale/checkout")
}
