import {
  clampPriceDropEndToEventStart,
} from "@/lib/events/salesWindow"
import mongoose, {
  Types,
} from "mongoose"

import {
  NextRequest,
  NextResponse,
} from "next/server"

import {
  getPlatformFeeDefaults,
} from "@/lib/commerce/getPlatformFeeDefaults"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import {
  buildPriceDropStrategy,
} from "@/lib/pricing/buildPriceDropStrategy"

import {
  calculateNextDropAt,
} from "@/lib/pricing/calculateNextDropAt"

import {
  toMinorUnits,
} from "@/lib/pricing/currencyUnits"

import {
  translateLocalizedFields,
} from "@/lib/translation/deepl"

import {
  createTicketTierSchema,
  validateTicketTierScheduleAgainstEvent,
} from "@/lib/validation/ticketTier"

import { getAllowedTicketCurrencies } from "@/lib/commerce/allowedTicketCurrencies"
import {
  authorizeEventAccess,
} from "@/lib/team/access"
import Event from "@/models/Event"

import PriceDropSchedule from "@/models/PriceDropSchedule"

import TicketTier from "@/models/TicketTier"

import User from "@/models/User"

export const dynamic =
  "force-dynamic"

export const runtime =
  "nodejs"

interface RouteProps {
  params:
    Promise<{
      eventId:
        string
    }>
}

function mobileError(
  code:
    string,
  status:
    number,
  details?:
    unknown,
) {
  return NextResponse.json(
    {
      ok:
        false,

      error: {
        code,

        ...(details !==
        undefined
          ? {
              details,
            }
          : {}),
      },
    },
    {
      status,

      headers:
        mobileCorsHeaders,
    },
  )
}

function mobileSuccess(
  data:
    unknown,
  status =
    200,
) {
  return NextResponse.json(
    {
      ok:
        true,

      data,
    },
    {
      status,

      headers:
        mobileCorsHeaders,
    },
  )
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function POST(
  request:
    NextRequest,
  {
    params,
  }:
    RouteProps,
) {
  const authenticatedUser =
    await requireMobileUser(
      request,
    )

  if (!authenticatedUser) {
    return mobileError(
      "authentication_required",
      401,
    )
  }

  const {
    eventId,
  } =
    await params

  if (
    !Types.ObjectId.isValid(
      eventId,
    )
  ) {
    return mobileError(
      "invalid_event_id",
      400,
    )
  }

  let requestBody:
    unknown

  try {
    requestBody =
      await request.json()
  } catch {
    return mobileError(
      "invalid_json",
      400,
    )
  }

  const validationResult =
    createTicketTierSchema.safeParse(
      requestBody,
    )

  if (
    !validationResult.success
  ) {
    return mobileError(
      "validation_failed",
      422,
      validationResult
        .error
        .flatten(),
    )
  }

  await dbConnect()

  const event =
    await Event.findById(
      eventId,
    )
      .select(
        [
          "_id",
          "promoterId",
          "status",
          "startsAt",
          "salesStartAt",
          "salesEndAt",
          "location.countryCode",
        ].join(" "),
      )
      .lean()

  if (!event) {
    return mobileError(
      "event_not_found",
      404,
    )
  }

  // Admin, the owner, or a team member with prices.edit
  // (Cantina item 6).
  const authorized =
    await authorizeEventAccess({
      userId:
        authenticatedUser.id,
      eventId,
      permission:
        "prices.edit",
    })

  if (!authorized.ok) {
    return mobileError(
      authorized.error,
      authorized.status,
    )
  }

  // The promoter account (owner) must be approved.
  if (!authorized.access.isAdmin) {
    const owner =
      await User.findById(
        authorized.promoterId,
      )
        .select("promoterStatus")
        .lean()

    if (
      owner?.promoterStatus !==
      "approved"
    ) {
      return mobileError(
        "promoter_not_approved",
        403,
      )
    }
  }

  if (
    ![
      "draft",
      "rejected",
      "published",
      "paused",
    ].includes(
      event.status,
    )
  ) {
    return mobileError(
      "event_not_editable",
      409,
    )
  }

  const promoter =
    await User.findById(
      event.promoterId,
    )
      .select(
        "platformCommissionRateBps",
      )
      .lean()

  if (!promoter) {
    return mobileError(
      "promoter_not_found",
      404,
    )
  }

  let platformCommissionRateBps =
    promoter
      .platformCommissionRateBps

  if (
    platformCommissionRateBps ===
      null ||
    platformCommissionRateBps ===
      undefined
  ) {
    const feeDefaults =
      await getPlatformFeeDefaults()

    platformCommissionRateBps =
      feeDefaults
        .platformCommissionRateBps
  }

  const input =
    validationResult.data

  const scheduleError =
    validateTicketTierScheduleAgainstEvent({
      ticketTier:
        input,

      eventSalesStartAt:
        event.salesStartAt,

      eventSalesEndAt:
        event.salesEndAt,
    })

  if (scheduleError) {
    return mobileError(
      scheduleError,
      422,
    )
  }

  const effectiveSalesEndAt =
    input.salesEndAt ??
    event.salesEndAt

  if (
    !effectiveSalesEndAt ||
    effectiveSalesEndAt <=
      new Date()
  ) {
    return mobileError(
      "ticket_sales_already_ended",
      409,
    )
  }

  // Only currencies the promoter's payout account can receive.
  const allowedCurrencies =
    await getAllowedTicketCurrencies({
      promoterId:
        event.promoterId.toString(),
      eventCountryCode:
        event.location?.countryCode ??
        null,
    })

  if (
    !allowedCurrencies.currencies.includes(
      input.currency,
    )
  ) {
    return mobileError(
      "currency_not_supported_for_payouts",
      422,
    )
  }

  const originalPrice =
    toMinorUnits(
      input.originalPrice,
      input.currency,
    )

  const minimumPrice =
    toMinorUnits(
      input.minimumPrice,
      input.currency,
    )

  let sourceLocale =
    input.sourceLocaleHint

  let translatedContent:
    | Awaited<
        ReturnType<
          typeof translateLocalizedFields<{
            name:
              string

            description:
              string
          }>
        >
      >["content"]
    | null =
    null

  try {
    const translation =
      await translateLocalizedFields(
        input.content,
        {
          sourceHint:
            input.sourceLocaleHint,
        },
      )

    sourceLocale =
      translation.sourceLocale

    translatedContent =
      translation.content
  } catch (error) {
    console.error(
      "Initial mobile ticket-tier translation failed:",
      error,
    )
  }

  const content =
    translatedContent ?? {
      [sourceLocale ===
      "en"
        ? "en"
        : sourceLocale ===
            "pt-BR"
          ? "pt"
          : "es"]:
        input.content,
    }

  const databaseSession =
    await mongoose.startSession()

  try {
    let createdTier:
      | {
          id:
            string

          pricingScheduleId:
            | string
            | null

          platformCommissionRateBps:
            number
        }
      | undefined

    await databaseSession.withTransaction(
      async () => {
        const tier =
          new TicketTier({
            eventId:
              event._id,

            promoterId:
              event.promoterId,

            content,

            sourceLocale,

            translationStatus:
              translatedContent
                ? "complete"
                : "pending",

            currency:
              input.currency,

            originalPrice,

            currentPrice:
              originalPrice,

            minimumPrice,

            totalQuantity:
              input.totalQuantity,

            platformCommissionRateBps,

            soldQuantity:
              0,

            reservedQuantity:
              0,

            minimumPurchase:
              input.minimumPurchase,

            maximumPurchase:
              input.maximumPurchase,

            salesStartAt:
              input.salesStartAt,

            salesEndAt:
              input.salesEndAt,

            displayOrder:
              input.displayOrder,

            pricingScheduleId:
              null,

            version:
              0,

            status:
              event.status ===
                "published"
                ? "active"
                : event.status ===
                    "paused"
                  ? "paused"
                  : "draft",
          })

        await tier.save({
          session:
            databaseSession,
        })

        let pricingScheduleId:
          | string
          | null =
          null

        if (
          input.pricingSchedule
        ) {
          const scheduleInput =
            input.pricingSchedule

          const generatedSchedule =
            buildPriceDropStrategy({
              strategy:
                scheduleInput
                  .strategy,

              originalPrice,

              minimumPrice,

              startAt:
                scheduleInput
                  .startAt,

              // Drops reach the lowest price by the event start; sales
              // may go on after it (Cantina item 2).
              endAt:
                clampPriceDropEndToEventStart({
                  dropStartAt:
                    scheduleInput
                      .startAt,
                  dropEndAt:
                    scheduleInput
                      .endAt,
                  eventStartsAt:
                    event.startsAt,
                }),
            })

          const nextDropAt =
            calculateNextDropAt({
              from:
                generatedSchedule
                  .startAt,

              intervalMinutes:
                generatedSchedule
                  .intervalMinutes,

              endAt:
                generatedSchedule
                  .endAt,
            })

          const schedule =
            new PriceDropSchedule({
              eventId:
                event._id,

              ticketTierId:
                tier._id,

              promoterId:
                event.promoterId,

              status:
                event.status ===
                  "published"
                  ? "active"
                  : event.status ===
                      "paused"
                    ? "paused"
                    : "draft",

              strategy:
                generatedSchedule
                  .strategy,

              trigger:
                generatedSchedule
                  .trigger,

              dropType:
                generatedSchedule
                  .dropType,

              dropValue:
                generatedSchedule
                  .dropValue,

              intervalMinutes:
                generatedSchedule
                  .intervalMinutes,

              inventoryStep:
                undefined,

              startAt:
                generatedSchedule
                  .startAt,

              endAt:
                generatedSchedule
                  .endAt,

              nextDropAt:
                nextDropAt ??
                undefined,

              lastDropAt:
                undefined,

              lastInventoryThreshold:
                undefined,

              totalDropsApplied:
                0,

              maximumDrops:
                generatedSchedule
                  .maximumDrops,

              history:
                [],
            })

          await schedule.save({
            session:
              databaseSession,
          })

          tier.pricingScheduleId =
            schedule._id

          await tier.save({
            session:
              databaseSession,
          })

          pricingScheduleId =
            schedule._id.toString()
        }

        createdTier = {
          id:
            tier._id.toString(),

          pricingScheduleId,

          platformCommissionRateBps:
            tier
              .platformCommissionRateBps,
        }
      },
    )

    if (!createdTier) {
      return mobileError(
        "ticket_tier_creation_failed",
        500,
      )
    }

    return mobileSuccess(
      {
        ticketTier:
          createdTier,
      },
      201,
    )
  } catch (error) {
    console.error(
      "Mobile ticket-tier creation error:",
      error,
    )

    return mobileError(
      "ticket_tier_creation_failed",
      500,
    )
  } finally {
    await databaseSession.endSession()
  }
}