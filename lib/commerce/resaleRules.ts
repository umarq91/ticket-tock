// lib/commerce/resaleRules.ts

import {
  areEventSalesOpen,
} from "@/lib/events/salesWindow"
import type { CommerceCurrency } from "@/types/commerce"

// One place for the TicketTock Market rules, so the website and the app
// always charge the same fees and accept the same events.

// Where resale is open, with the currency tickets are sold and sellers are
// paid in. Sellers are paid through Stripe Connect, and Stripe only pays
// Mexican sellers from a Mexican Stripe account, which in turn can't pay
// sellers in the US, UK or EU (docs.stripe.com/connect/cross-border-payouts).
// So before adding a country here, check the Stripe account can pay it.
export const OPEN_RESALE_MARKETS: Readonly<Record<string, CommerceCurrency>> = {
  MX: "MXN",
}

// Currencies tickets can be sold, and sellers paid, in.
export const OPEN_RESALE_CURRENCIES: readonly CommerceCurrency[] =
  [...new Set(Object.values(OPEN_RESALE_MARKETS))]

// Seller fee: 5% of the listing price (the "secure-sale" fee), taken from
// the seller's proceeds and never added to the buyer's total. TicketTock
// absorbs Stripe's processing fee, so nothing else is deducted from the
// seller. Each listing stores the rate it was created with, so changing
// this only affects new listings.
export const RESALE_SELLER_FEE_RATE_BPS =
  500

// Buyer fee: 11% of the listing price, added on top at checkout.
export const RESALE_BUYER_FEE_RATE_BPS =
  1100

// Fields an event query must select for isEventOpenForResale.
export const RESALE_EVENT_FIELDS =
  "status startsAt salesEndAt resaleEnabled"

export interface ResaleEventFields {
  status: string
  startsAt: Date
  salesEndAt?: Date | null
  resaleEnabled?: boolean | null
}

// Promoters can switch resale off per event; events saved before the switch
// existed have no value and count as on.
export function isEventResaleSwitchedOn(
  resaleEnabled:
    | boolean
    | null
    | undefined,
) {
  return resaleEnabled !== false
}

export function isEventOpenForResale(
  event:
    | ResaleEventFields
    | null
    | undefined,
  now: Date,
) {
  if (!event) {
    return false
  }

  // TockTrade follows the event's ticket sales: open until they close,
  // which may be after the start (Cantina item 2).
  if (
    event.status !==
      "published" ||
    !areEventSalesOpen(
      event,
      now,
    )
  ) {
    return false
  }

  return isEventResaleSwitchedOn(
    event.resaleEnabled,
  )
}

// Mongo filter for listing pages: hides events that cannot be resold.
export const RESALE_EVENT_QUERY_FILTER = {
  resaleEnabled: {
    $ne: false,
  },
}

export function calculateResaleFees(
  listingPrice: number,
) {
  const sellerFee =
    Math.round(
      listingPrice *
      (
        RESALE_SELLER_FEE_RATE_BPS /
        10000
      ),
    )

  const buyerFee =
    Math.round(
      listingPrice *
      (
        RESALE_BUYER_FEE_RATE_BPS /
        10000
      ),
    )

  return {
    sellerFee,
    buyerFee,
    sellerProceeds:
      listingPrice -
      sellerFee,
    buyerTotal:
      listingPrice +
      buyerFee,
  }
}
