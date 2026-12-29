import type {
  CommerceCurrency,
} from "@/types/commerce"

export const SUPPORTED_PAYOUT_COUNTRIES =
  [
    "MX",
    "US",
    "GB",
    "AT",
    "BE",
    "CY",
    "DE",
    "EE",
    "ES",
    "FI",
    "FR",
    "GR",
    "HR",
    "IE",
    "IT",
    "LT",
    "LU",
    "LV",
    "MT",
    "NL",
    "PT",
    "SI",
    "SK",
  ] as const

export type PayoutCountry =
  (typeof SUPPORTED_PAYOUT_COUNTRIES)[number]

const EURO_COUNTRIES =
  new Set<string>([
    "AT",
    "BE",
    "CY",
    "DE",
    "EE",
    "ES",
    "FI",
    "FR",
    "GR",
    "HR",
    "IE",
    "IT",
    "LT",
    "LU",
    "LV",
    "MT",
    "NL",
    "PT",
    "SI",
    "SK",
  ])

export function getSupportedPayoutCurrencies(
  countryCode: string,
): CommerceCurrency[] {
  const country =
    countryCode
      .trim()
      .toUpperCase()

  if (country === "MX") {
    return [
      "MXN",
    ]
  }

  if (country === "US") {
    return [
      "USD",
    ]
  }

  if (country === "GB") {
    return [
      "GBP",
    ]
  }

  if (
    EURO_COUNTRIES.has(
      country,
    )
  ) {
    return [
      "EUR",
    ]
  }

  return []
}

/**
 * Countries where producers are paid with Stripe Global Payouts (money sent
 * from TicketTock's Stripe Treasury account to the producer's local bank)
 * instead of a Connect transfer. Each one only opens when listed in the
 * GLOBAL_PAYOUTS_COUNTRIES setting, for example "MX,PE". It's empty by
 * default, so nothing changes until Stripe has enabled Global Payouts and
 * the country's currency.
 *
 * BRL, ARS and COP also need Stripe's private-preview access.
 */
export const GLOBAL_PAYOUT_COUNTRIES: Record<
  string,
  CommerceCurrency
> = {
  BR: "BRL",
  MX: "MXN",
  PE: "PEN",
  AR: "ARS",
  CO: "COP",
}

export function getEnabledGlobalPayoutCountries(): string[] {
  return (
    process.env.GLOBAL_PAYOUTS_COUNTRIES ?? ""
  )
    .split(",")
    .map((entry) =>
      entry.trim().toUpperCase(),
    )
    .filter((country) =>
      Boolean(
        GLOBAL_PAYOUT_COUNTRIES[country],
      ),
    )
}

export type PayoutRoute =
  | "connect"
  | "global_payouts"

/**
 * How a producer in this country is paid, or null when TicketTock can't
 * pay producers there yet.
 */
export function getPayoutRoute(
  countryCode: string,
): PayoutRoute | null {
  const country =
    countryCode
      .trim()
      .toUpperCase()

  // Switched-on Global Payouts countries come first, so a country that is
  // also a Connect country (Mexico) moves over when it's listed.
  if (
    getEnabledGlobalPayoutCountries()
      .includes(country)
  ) {
    return "global_payouts"
  }

  if (
    getSupportedPayoutCurrencies(country)
      .length > 0
  ) {
    return "connect"
  }

  return null
}

/**
 * Currencies a producer in this country can be paid in, by either route.
 */
export function getPayableCurrencies(
  countryCode: string,
): CommerceCurrency[] {
  const country =
    countryCode
      .trim()
      .toUpperCase()

  const connect =
    getSupportedPayoutCurrencies(country)

  if (connect.length > 0) {
    return connect
  }

  return getEnabledGlobalPayoutCountries()
    .includes(country)
    ? [
      GLOBAL_PAYOUT_COUNTRIES[country],
    ]
    : []
}

/**
 * Every country a producer can choose on the payout page today, with its
 * payout currencies. Global Payouts countries appear only when switched on.
 */
export function getPayoutCountryOptions(): {
  code: string
  currencies: CommerceCurrency[]
  route: PayoutRoute
}[] {
  return [
    ...new Set([
      ...SUPPORTED_PAYOUT_COUNTRIES,
      ...getEnabledGlobalPayoutCountries(),
    ]),
  ].map((code) => ({
    code,
    currencies:
      getPayableCurrencies(code),
    route:
      getPayoutRoute(code) ??
      "connect",
  }))
}
