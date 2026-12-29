// lib/pricing/currencyUnits.ts

const ZERO_DECIMAL_CURRENCIES =
  new Set([
    "CLP",
    "JPY",
    "KRW",
  ])

export function toMinorUnits(
  amount: number,
  currency: string,
) {
  return ZERO_DECIMAL_CURRENCIES.has(
    currency.toUpperCase(),
  )
    ? Math.round(amount)
    : Math.round(
        amount * 100,
      )
}

export function toMajorUnits(
  amount: number,
  currency: string,
) {
  return ZERO_DECIMAL_CURRENCIES.has(
    currency.toUpperCase(),
  )
    ? amount
    : amount / 100
}