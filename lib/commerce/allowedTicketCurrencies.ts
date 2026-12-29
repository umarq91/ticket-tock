// lib/commerce/allowedTicketCurrencies.ts

import "server-only"

import {
  getPayableCurrencies,
} from "@/lib/commerce/payoutCurrencies"
import PromoterAccount from "@/models/PromoterAccount"
import {
  OPEN_CURRENCIES,
  type CommerceCurrency,
} from "@/types/commerce"

export interface AllowedTicketCurrencies {
  currencies: CommerceCurrency[]
  /** Where the limit comes from, so the form can explain it. */
  source:
  | "payout_account"
  | "event_country"
  | "not_available"
  | "any"
}

/**
 * The currencies an event's tickets may be sold in: only what the
 * promoter's payout account can receive, so sales never build up a balance
 * that can't be paid out (or that would need a currency exchange). Before a
 * payout account exists, the currency of the event's country is used.
 */
export async function getAllowedTicketCurrencies({
  promoterId,
  eventCountryCode,
}: {
  promoterId: string
  eventCountryCode?: string | null
}): Promise<AllowedTicketCurrencies> {
  const account =
    await PromoterAccount.findOne({
      promoterId,
    })
      .select("countryCode")
      .lean()

  if (account?.countryCode) {
    const currencies =
      getPayableCurrencies(
        account.countryCode,
      )

    if (currencies.length > 0) {
      return {
        currencies,
        source: "payout_account",
      }
    }
  }

  if (eventCountryCode) {
    const currencies =
      getPayableCurrencies(
        eventCountryCode,
      )

    if (currencies.length > 0) {
      return {
        currencies,
        source: "event_country",
      }
    }

    // A country TicketTock can't pay promoters in yet (for example Brazil):
    // don't let sales start in a currency nobody can be paid in.
    return {
      currencies: [],
      source: "not_available",
    }
  }

  return {
    currencies: [
      ...OPEN_CURRENCIES,
    ],
    source: "any",
  }
}
