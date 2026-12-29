// lib/validation/ticketTier.ts

import { localeSchema } from "@/lib/validation/locale"
import {
  z,
} from "zod"

import {
  PRICE_DROP_STRATEGIES,
  PRICE_DROP_TRIGGERS,
  PRICE_DROP_TYPES,
} from "@/types/price-drop"
import {
  SUPPORTED_CURRENCIES,
} from "@/types/ticket-tier"
import {
  lowestAllowedMinimumPrice,
} from "@/lib/pricing/minimumPriceRule"

const optionalLocalizedTextSchema =
  z.object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(120),

    description: z
      .string()
      .trim()
      .max(600)
      .optional()
      .default(""),
  })

const priceDropScheduleSchema =
  z
    .object({
      strategy: z.enum(
        PRICE_DROP_STRATEGIES,
      ),

      startAt:
        z.coerce.date(),

      endAt:
        z.coerce.date(),
    })
    .superRefine(
      (
        schedule,
        context,
      ) => {
        if (
          schedule.endAt <=
          schedule.startAt
        ) {
          context.addIssue({
            code:
              z.ZodIssueCode
                .custom,

            path: [
              "endAt",
            ],

            message:
              "end_before_start",
          })
        }
      },
    )

export const createTicketTierSchema =
  z
    .object({
      sourceLocaleHint: localeSchema
        .default(
          "es-MX",
        ),

      content:
        optionalLocalizedTextSchema,

      currency: z
        .enum(
          SUPPORTED_CURRENCIES,
        )
        .default("MXN"),

      originalPrice: z
        .number()
        .min(0),

      minimumPrice: z
        .number()
        .min(0),

      totalQuantity: z
        .number()
        .int()
        .min(1),

      minimumPurchase: z
        .number()
        .int()
        .min(1)
        .default(1),

      maximumPurchase: z
        .number()
        .int()
        .min(1)
        .max(100)
        .default(10),

      salesStartAt: z.coerce
        .date()
        .optional(),

      salesEndAt: z.coerce
        .date()
        .optional(),

      displayOrder: z
        .number()
        .int()
        .min(0)
        .default(0),

      pricingSchedule:
        priceDropScheduleSchema.optional(),
    })
    .superRefine(
      (tier, context) => {
        if (
          tier.pricingSchedule &&
          tier.minimumPrice >=
          tier.originalPrice
        ) {
          context.addIssue({
            code:
              z.ZodIssueCode.custom,

            path: [
              "minimumPrice",
            ],

            message:
              "price_drop_range_required",
          })
        }

        // Price drops never take a ticket to free or close to it
        // (lib/pricing/minimumPriceRule.ts).
        if (
          tier.pricingSchedule &&
          tier.originalPrice > 0 &&
          tier.minimumPrice <
          lowestAllowedMinimumPrice(
            tier.originalPrice,
            tier.currency,
          )
        ) {
          context.addIssue({
            code:
              z.ZodIssueCode.custom,
            path: ["minimumPrice"],
            message:
              "minimum_price_too_low",
          })
        }

        if (
          tier.minimumPrice >
          tier.originalPrice
        ) {
          context.addIssue({
            code:
              z.ZodIssueCode.custom,
            path: ["minimumPrice"],
            message:
              "minimum_above_original",
          })
        }

        if (
          tier.maximumPurchase <
          tier.minimumPurchase
        ) {
          context.addIssue({
            code:
              z.ZodIssueCode.custom,
            path: [
              "maximumPurchase",
            ],
            message:
              "maximum_below_minimum",
          })
        }

        if (
          tier.salesStartAt &&
          tier.salesEndAt &&
          tier.salesEndAt <=
          tier.salesStartAt
        ) {
          context.addIssue({
            code:
              z.ZodIssueCode.custom,
            path: ["salesEndAt"],
            message:
              "sales_end_before_start",
          })
        }
      },
    )

export type CreateTicketTierInput =
  z.infer<
    typeof createTicketTierSchema
  >

interface ValidateTicketTierScheduleOptions {
  ticketTier:
  CreateTicketTierInput

  eventSalesStartAt:
  | Date
  | null
  | undefined

  eventSalesEndAt:
  | Date
  | null
  | undefined
}

export function validateTicketTierScheduleAgainstEvent({
  ticketTier,
  eventSalesStartAt,
  eventSalesEndAt,
}: ValidateTicketTierScheduleOptions):
  | string
  | null {
  if (
    !eventSalesStartAt ||
    !eventSalesEndAt
  ) {
    return "event_sales_window_missing"
  }

  const effectiveSalesStartAt =
    ticketTier.salesStartAt ??
    eventSalesStartAt

  const effectiveSalesEndAt =
    ticketTier.salesEndAt ??
    eventSalesEndAt

  if (
    effectiveSalesStartAt <
    eventSalesStartAt
  ) {
    return "ticket_sales_start_before_event_sales"
  }

  if (
    effectiveSalesStartAt >
    eventSalesEndAt
  ) {
    return "ticket_sales_start_after_event_sales"
  }

  if (
    effectiveSalesEndAt >
    eventSalesEndAt
  ) {
    return "ticket_sales_end_after_event_sales"
  }

  if (
    effectiveSalesEndAt <=
    effectiveSalesStartAt
  ) {
    return "ticket_sales_end_before_start"
  }

  if (
    ticketTier.pricingSchedule
  ) {
    // Fit the drops inside this ticket's own sales window instead of
    // refusing a minute's difference (e.g. drops defaulting to when the
    // event's sales opened, ticket sales starting "now"). Callers save the
    // adjusted times.
    if (
      ticketTier.pricingSchedule.startAt <
      effectiveSalesStartAt
    ) {
      ticketTier.pricingSchedule.startAt =
        effectiveSalesStartAt
    }

    if (
      ticketTier.pricingSchedule.endAt >
      effectiveSalesEndAt
    ) {
      ticketTier.pricingSchedule.endAt =
        effectiveSalesEndAt
    }

    const {
      startAt,
      endAt,
    } =
      ticketTier.pricingSchedule

    if (
      startAt <
      effectiveSalesStartAt
    ) {
      return "pricing_start_before_ticket_sales"
    }

    if (
      startAt >
      effectiveSalesEndAt
    ) {
      return "pricing_start_after_ticket_sales"
    }

    if (
      endAt >
      effectiveSalesEndAt
    ) {
      return "pricing_end_after_ticket_sales"
    }

    if (
      endAt <= startAt
    ) {
      return "pricing_end_before_start"
    }
  }

  return null
}