// lib/pricing/minimumPriceRule.ts
//
// A ticket type with price drops can't drop to free or close to it: its
// lowest price is at least 10% of the starting price, and never below about
// US$1 in the ticket's currency (MXN 20). Fixed-price tickets are not
// affected. Amounts are in major units (what the promoter types), rounded
// up to whole units. The app has the same rule in
// src/lib/pricing/minimum-price-rule.ts; keep them in step.

import type { CommerceCurrency } from "@/types/commerce"

export const PRICE_DROP_FLOOR_SHARE = 0.1

export const PRICE_DROP_MINIMUM_BY_CURRENCY: Record<
  CommerceCurrency,
  number
> = {
  CLP: 1000,
  USD: 1,
  EUR: 1,
  GBP: 1,
  BRL: 5,
  MXN: 20,
  PEN: 4,
  ARS: 1000,
  COP: 4000,
}

export function lowestAllowedMinimumPrice(
  originalPrice: number,
  currency: string,
) {
  const currencyMinimum =
    PRICE_DROP_MINIMUM_BY_CURRENCY[
      currency as CommerceCurrency
    ] ?? 1

  return Math.max(
    currencyMinimum,
    Math.ceil(
      originalPrice *
        PRICE_DROP_FLOOR_SHARE,
    ),
  )
}
