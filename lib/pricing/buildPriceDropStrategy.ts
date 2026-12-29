// lib/pricing/buildPriceDropStrategy.ts

import type {
  PriceDropStrategy,
} from "@/types/price-drop"

interface BuildPriceDropStrategyParams {
  strategy:
    PriceDropStrategy
  originalPrice: number
  minimumPrice: number
  startAt: Date
  endAt: Date
}

export interface PriceDropPoint {
  dropNumber: number
  dropAt: Date
  price: number
}

export interface GeneratedPriceDropSchedule {
  strategy:
    PriceDropStrategy
  trigger: "time"
  dropType: "fixed"
  dropValue: number
  intervalMinutes: number
  maximumDrops: number
  startAt: Date
  endAt: Date
  points: PriceDropPoint[]
}

const STRATEGY_CONFIG = {
  gentle_glide: {
    drops: 8,
    firstDropPosition:
      null,
  },

  big_steps: {
    drops: 3,
    firstDropPosition:
      null,
  },

  final_rush: {
    drops: 1,
    firstDropPosition:
      0.8,
  },
} as const

export function buildPriceDropStrategy({
  strategy,
  originalPrice,
  minimumPrice,
  startAt,
  endAt,
}: BuildPriceDropStrategyParams): GeneratedPriceDropSchedule {
  if (
    endAt <= startAt
  ) {
    throw new Error(
      "pricing_end_before_start",
    )
  }

  if (
    minimumPrice >=
    originalPrice
  ) {
    throw new Error(
      "price_drop_range_required",
    )
  }

  const config =
    STRATEGY_CONFIG[
      strategy
    ]

  const totalMinutes =
    Math.floor(
      (
        endAt.getTime() -
        startAt.getTime()
      ) /
        60000,
    )

  const intervalMinutes =
    strategy ===
    "final_rush"
      ? Math.max(
          1,
          Math.floor(
            totalMinutes *
              config.firstDropPosition!,
          ),
        )
      : Math.max(
          1,
          Math.floor(
            totalMinutes /
              (config.drops + 1),
          ),
        )

  const priceDifference =
    originalPrice -
    minimumPrice

  const dropValue =
    Math.max(
      1,
      Math.ceil(
        priceDifference /
          config.drops,
      ),
    )

  const points:
    PriceDropPoint[] = []

  for (
    let index = 1;
    index <= config.drops;
    index += 1
  ) {
    const dropAt =
      new Date(
        startAt.getTime() +
          intervalMinutes *
            index *
            60000,
      )

    if (dropAt > endAt) {
      break
    }

    points.push({
      dropNumber: index,

      dropAt,

      price:
        Math.max(
          minimumPrice,

          originalPrice -
            dropValue *
              index,
        ),
    })
  }

  return {
    strategy,
    trigger: "time",
    dropType: "fixed",
    dropValue,
    intervalMinutes,
    maximumDrops:
      config.drops,
    startAt,
    endAt,
    points,
  }
}