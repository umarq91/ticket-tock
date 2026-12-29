// Product switches that are not secrets.

// Resale-only is the new product default. The legacy primary-ticketing
// implementation remains available for an explicitly selected deployment.
export const PRIMARY_TICKETING_ENABLED =
  process.env.NEXT_PUBLIC_PRIMARY_TICKETING_ENABLED === "true"

// TockTrade (resale). On for the staging site automatically
// (next.config.ts); off on live unless NEXT_PUBLIC_RESALE_ENABLED=true is set
// there, which waits for the Market to be approved for customers. When off, the menu links, the Market
// page, new listings, purchases and the "resell" controls are all hidden or
// refused. Sellers with a listing already open can still cancel it.
export const RESALE_ENABLED =
  process.env.NEXT_PUBLIC_RESALE_ENABLED ===
  "true"

// TockTrade for tickets bought on other platforms (Ticketmaster, Puntoticket
// and so on). A separate switch, so resale of TicketTock tickets can open on
// live while other-platform resale stays off (its seller payouts are not
// built yet). Only ever on when RESALE_ENABLED is on. Staging: always on.
export const EXTERNAL_RESALE_ENABLED =
  RESALE_ENABLED &&
  process.env.NEXT_PUBLIC_EXTERNAL_RESALE_ENABLED ===
  "true"

// TockMission (referral program). On for the staging site automatically
// (next.config.ts); off on live unless NEXT_PUBLIC_TOCKMISSION_ENABLED=true is
// set there. When off: no referral codes are created, no referrals are
// attributed, no earnings are recorded, and every TockMission page and API
// answers "not found". Nothing about resale/TockTrade depends on this switch.
export const TOCKMISSION_ENABLED =
  process.env.NEXT_PUBLIC_TOCKMISSION_ENABLED ===
  "true"

// Price-drop guarantee: buy now, and if the price of your ticket type drops
// before the event, the difference goes to your TockCredit
// (lib/pricing/priceDropGuarantee.ts). On for the staging site automatically
// (next.config.ts); off on live until NEXT_PUBLIC_PRICE_DROP_GUARANTEE_ENABLED
// =true is set there, which waits for the lawyer's sign-off on the wording.
// Only tickets bought on or after PRICE_DROP_GUARANTEE_STARTS_AT (if set) are
// covered, so turning it on never pays out for older sales.
export const PRICE_DROP_GUARANTEE_ENABLED =
  process.env.NEXT_PUBLIC_PRICE_DROP_GUARANTEE_ENABLED ===
  "true"
