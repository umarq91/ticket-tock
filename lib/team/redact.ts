// lib/team/redact.ts
//
// Removes what a team member may not see from the dashboard data
// (Cantina build list item 6): ticket numbers without "sales.view",
// money without "revenue.view". The owner and admins see everything.

import type {
  PromoterHome,
} from "@/lib/dashboard/loadPromoterHome"
import {
  can,
  type PromoterAccess,
} from "@/lib/team/permissions"

export function redactPromoterHome(
  home: PromoterHome,
  access: Pick<
    PromoterAccess,
    "isOwner" | "isAdmin" | "permissions"
  >,
): PromoterHome {
  const seesSales =
    can(access, "sales.view")

  const seesMoney =
    can(access, "revenue.view")

  return {
    ...home,

    events:
      home.events.map(
        (event) => ({
          ...event,
          soldQuantity:
            seesSales
              ? event.soldQuantity
              : 0,
          totalQuantity:
            seesSales
              ? event.totalQuantity
              : 0,
          grossSales:
            seesMoney
              ? event.grossSales
              : null,
        }),
      ),

    stats: {
      ...home.stats,
      ticketsSold:
        seesSales
          ? home.stats.ticketsSold
          : 0,
      conversionRate:
        seesSales
          ? home.stats.conversionRate
          : 0,
      grossSales:
        seesMoney
          ? home.stats.grossSales
          : [],
    },
  }
}
