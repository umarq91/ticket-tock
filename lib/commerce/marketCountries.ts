// lib/commerce/marketCountries.ts

import {
  getEnabledGlobalPayoutCountries,
} from "./payoutCurrencies"

/**
 * Countries TicketTock plans to sell in, with their local currency, before
 * a way to pay promoters there is in place. Selling opens per country once
 * a payout route exists (see payoutCurrencies.ts); until then the ticket
 * form says sales there are coming soon instead of guessing a currency.
 *
 * Adding a market later: add its currency to COMMERCE_CURRENCIES, give it a
 * payout route in getSupportedPayoutCurrencies, and remove it from here.
 */
export const UPCOMING_MARKETS: Record<
  string,
  {
    currency: string
  }
> = {
  AR: { currency: "ARS" },
  BR: { currency: "BRL" },
  CO: { currency: "COP" },
  MX: { currency: "MXN" },
  PE: { currency: "PEN" },
  UY: { currency: "UYU" },
}

export function isUpcomingMarket(
  countryCode: string | null | undefined,
) {
  if (!countryCode) {
    return false
  }

  const country =
    countryCode.trim().toUpperCase()

  // Open once its Global Payouts are switched on.
  return Boolean(
    UPCOMING_MARKETS[country] &&
    !getEnabledGlobalPayoutCountries()
      .includes(country),
  )
}
