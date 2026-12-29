// lib/pricing/planResalePriceDrop.ts
//
// TockTrade sellers pick the same pricing strategies promoters do (Fixed
// Price, Gentle Glide, Big Steps, Final Rush). This turns a seller's choice
// into the same generated schedule promoters get from
// buildPriceDropStrategy: drops run from listing until the buyers' cut-off,
// never below the seller's lowest price.
//
// Pure (no database): shared by the website, the app API and the tests in
// scripts/test-resale-price-drops.mjs.

import {
  buildPriceDropStrategy,
  type GeneratedPriceDropSchedule,
} from "@/lib/pricing/buildPriceDropStrategy"
import {
  calculateNextDropAt,
} from "@/lib/pricing/calculateNextDropAt"
import {
  otherAppSalesEndAt,
  type OtherAppDeliveryMethod,
} from "@/lib/commerce/otherAppCutoffs"
import {
  PRICE_DROP_STRATEGIES,
  type PriceDropStrategy,
  type TicketPricingOption,
} from "@/types/price-drop"

export type ResaleListingKind =
  | "tickettock"
  | "other_app"

// Tickets from other apps stop selling at their own cut-off (QR tickets at
// the start, transfers 1 hour before: lib/commerce/otherAppCutoffs.ts), so
// their drops end there. TicketTock tickets end at the event start, like a
// promoter's ticket type (clampPriceDropEndToEventStart).
// Less than this between listing and the end: too close to the event for
// a schedule of drops.
export const RESALE_PRICE_DROP_MIN_WINDOW_MS =
  2 * 60 * 60 * 1000

export function resalePriceDropEndAt(
  kind: ResaleListingKind,
  eventStartsAt: Date,
  // Other-app tickets only.
  deliveryMethod?: OtherAppDeliveryMethod,
) {
  return kind === "other_app"
    ? otherAppSalesEndAt(
      deliveryMethod ??
        "platform_transfer",
      eventStartsAt,
    )
    : eventStartsAt
}

export function isPriceDropStrategy(
  option: TicketPricingOption,
): option is PriceDropStrategy {
  return (
    PRICE_DROP_STRATEGIES as readonly string[]
  ).includes(option)
}

export type ResalePriceDropRefusal =
  | "price_drop_range_required"
  | "price_drop_too_close_to_event"

export type ResalePriceDropPlan =
  | {
    ok: true
    // null for Fixed Price: no schedule.
    schedule:
      | (GeneratedPriceDropSchedule & {
        nextDropAt: Date | null
      })
      | null
  }
  | {
    ok: false
    error: ResalePriceDropRefusal
  }

export function planResalePriceDrop({
  kind,
  deliveryMethod,
  pricingStrategy,
  originalPrice,
  minimumPrice,
  eventStartsAt,
  now,
}: {
  kind: ResaleListingKind
  // Other-app tickets: when they stop selling depends on it.
  deliveryMethod?: OtherAppDeliveryMethod
  pricingStrategy: TicketPricingOption
  originalPrice: number
  minimumPrice: number
  eventStartsAt: Date
  now: Date
}): ResalePriceDropPlan {
  if (
    !isPriceDropStrategy(
      pricingStrategy,
    )
  ) {
    return {
      ok: true,
      schedule: null,
    }
  }

  if (
    !Number.isFinite(
      minimumPrice,
    ) ||
    minimumPrice < 1 ||
    minimumPrice >=
      originalPrice
  ) {
    return {
      ok: false,
      error:
        "price_drop_range_required",
    }
  }

  const endAt =
    resalePriceDropEndAt(
      kind,
      eventStartsAt,
      deliveryMethod,
    )

  if (
    endAt.getTime() -
      now.getTime() <
    RESALE_PRICE_DROP_MIN_WINDOW_MS
  ) {
    return {
      ok: false,
      error:
        "price_drop_too_close_to_event",
    }
  }

  const generated =
    buildPriceDropStrategy({
      strategy:
        pricingStrategy,
      originalPrice,
      minimumPrice,
      startAt: now,
      endAt,
    })

  return {
    ok: true,
    schedule: {
      ...generated,
      nextDropAt:
        calculateNextDropAt({
          from:
            generated.startAt,
          intervalMinutes:
            generated.intervalMinutes,
          endAt:
            generated.endAt,
        }),
    },
  }
}
