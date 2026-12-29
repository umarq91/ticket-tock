// lib/pricing/calculateNextPrice.ts

import type {
  PriceDropType,
} from "@/types/price-drop"

interface CalculateNextPriceParams {
  currentPrice: number
  minimumPrice: number
  dropType: PriceDropType
  dropValue: number
}

export function calculateNextPrice({
  currentPrice,
  minimumPrice,
  dropType,
  dropValue,
}: CalculateNextPriceParams) {
  if (
    currentPrice <=
    minimumPrice
  ) {
    return minimumPrice
  }

  let reduction: number

  if (
    dropType === "percentage"
  ) {
    reduction = Math.round(
      currentPrice *
        (dropValue / 100),
    )
  } else {
    reduction =
      Math.round(dropValue)
  }

  const effectiveReduction =
    Math.max(1, reduction)

  return Math.max(
    minimumPrice,
    currentPrice -
      effectiveReduction,
  )
}