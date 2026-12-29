import {
  resolveTicketsRemainingDisplay,
} from "@/lib/events/ticketsRemaining"
import {
  Types,
} from "mongoose"

import {
  NextRequest,
  NextResponse,
} from "next/server"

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
  isEventResaleSwitchedOn,
} from "@/lib/commerce/resaleRules"
import {
  RESALE_ENABLED,
} from "@/lib/features"
import {
  authorizeEventManager,
} from "@/lib/events/authorizeEventManager"
import {
  DraftEventDeletionError,
  deleteDraftEvent,
} from "@/lib/events/deleteDraftEvent"
import {
  authorizeEventAccess,
} from "@/lib/team/access"
import Event from "@/models/Event"

import PriceDropSchedule from "@/models/PriceDropSchedule"

import TicketTier from "@/models/TicketTier"
import {
  sortStages,
} from "@/lib/events/ticketStages"
import {
  can,
} from "@/lib/team/permissions"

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
) {
  return NextResponse.json(
    {
      ok:
        false,

      error: {
        code,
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
) {
  return NextResponse.json(
    {
      ok:
        true,

      data,
    },
    {
      status:
        200,

      headers:
        mobileCorsHeaders,
    },
  )
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function GET(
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

  const requestedLocale =
    request.nextUrl
      .searchParams
      .get("locale")

  const locale =
    requestedLocale ===
      "pt-BR"
      ? "pt-BR"
      : requestedLocale ===
          "en"
        ? "en"
        : "es-MX"

  await dbConnect()

  const event =
    await Event.findById(
      eventId,
    )
      .select(
        [
          "promoterId",
          "slug",
          "sourceLocale",
          "content",
          "category",
          "resaleEnabled",
          "ticketStages",
          "ticketsRemainingDisplay",
          "ticketsRemainingLowThreshold",
          "status",
          "visibility",
          "translationStatus",
          "startsAt",
          "endsAt",
          "timezone",
          "location",
          "salesStartAt",
          "salesEndAt",
          "minimumAge",
          "coverImage",
          "galleryImages",
          "rejectionReason",
          "cancellationReason",
          "cancellationRequestedAt",
          "cancellationRequestReason",
          "submittedAt",
          "createdAt",
          "updatedAt",
        ].join(" "),
      )
      .lean()

  if (!event) {
    return mobileError(
      "event_not_found",
      404,
    )
  }

  // Admin, the owner, or a team member with events.edit
  // (Cantina item 6).
  const authorized =
    await authorizeEventAccess({
      userId:
        authenticatedUser.id,
      eventId,
      permission:
        "events.edit",
    })

  if (!authorized.ok) {
    return mobileError(
      authorized.error,
      authorized.status,
    )
  }

  // Ticket counts only for those who may see sales (Cantina item 6).
  const seesSales =
    can(
      authorized.access,
      "sales.view",
    )

  const [
    tiers,
    schedules,
  ] =
    await Promise.all([
      TicketTier.find({
        eventId:
          event._id,
      })
        .sort({
          displayOrder:
            1,

          createdAt:
            1,
        })
        .lean(),

      PriceDropSchedule.find({
        eventId:
          event._id,
      }).lean(),
    ])

  const scheduleMap =
    new Map(
      schedules.map(
        schedule => [
          schedule
            .ticketTierId
            .toString(),

          schedule,
        ],
      ),
    )

  const eventContent =
    locale ===
      "pt-BR"
      ? event.content?.pt ??
        event.content?.es ??
        event.content?.en
      : locale ===
          "en"
        ? event.content?.en ??
          event.content?.es ??
          event.content?.pt
        : event.content?.es ??
          event.content?.en ??
          event.content?.pt


  const stageOrder =
    new Map(
      sortStages(tiers).map(
        (tier, index) => [
          tier._id.toString(),
          index + 1,
        ],
      ),
    )

  return mobileSuccess({
    event: {
      id:
        event._id.toString(),

      slug:
        event.slug,

      title:
        eventContent?.title ??
        "",

      summary:
        eventContent
          ?.shortDescription ??
        "",

      description:
        eventContent
          ?.description ??
        "",

      sourceLocale:
        event.sourceLocale,

      category:
        event.category,

      status:
        event.status,

      visibility:
        event.visibility,

      translationStatus:
        event.translationStatus,

      startsAt:
        event.startsAt
          .toISOString(),

      endsAt:
        event.endsAt
          ?.toISOString() ??
        null,

      timezone:
        event.timezone,

      location:
        event.location,

      salesStartAt:
        event.salesStartAt
          ?.toISOString() ??
        null,

      salesEndAt:
        event.salesEndAt
          ?.toISOString() ??
        null,

      minimumAge:
        event.minimumAge ??
        null,

      // Price mode: false = TicketTock price drops, true = rising stages.
      ticketStages:
        event.ticketStages === true,

      // Whether buyers see tickets left (Cantina item 5).
      ticketsRemaining: {
        display:
          resolveTicketsRemainingDisplay(
            event,
          ),

        lowThreshold:
          event.ticketsRemainingLowThreshold ??
          null,
      },

      // Market switch; null while the Market is off
      // (live), so the app hides the card.
      resale:
        RESALE_ENABLED
          ? {
            enabled:
              isEventResaleSwitchedOn(
                event.resaleEnabled,
              ),

            // The app still reads these two.
            footballCheckNeeded:
              false,

            sportType:
              null,
          }
          : null,

      coverImage:
        event.coverImage ??
        null,

      galleryImages:
        event.galleryImages ??
        [],

      rejectionReason:
        event.rejectionReason ??
        null,

      cancellationReason:
        event.cancellationReason ??
        null,

      cancellationRequestedAt:
        event.cancellationRequestedAt
          ?.toISOString() ??
        null,

      cancellationRequestReason:
        event.cancellationRequestReason ??
        null,

      submittedAt:
        event.submittedAt
          ?.toISOString() ??
        null,

      createdAt:
        event.createdAt
          .toISOString(),

      updatedAt:
        event.updatedAt
          .toISOString(),
    },

    ticketTiers:
      tiers.map(
        tier => {
          // Rising stages: the order ticket types open in (1, 2, …).
          const stageNumber =
            stageOrder.get(
              tier._id.toString(),
            ) ?? null

          const content =
            locale ===
              "pt-BR"
              ? tier.content?.pt ??
                tier.content?.es ??
                tier.content?.en
              : locale ===
                  "en"
                ? tier.content?.en ??
                  tier.content?.es ??
                  tier.content?.pt
                : tier.content?.es ??
                  tier.content?.en ??
                  tier.content?.pt

          const schedule =
            scheduleMap.get(
              tier._id.toString(),
            )

          return {
            id:
              tier._id.toString(),

            name:
              content?.name ??
              "",

            description:
              content
                ?.description ??
              "",

            currency:
              tier.currency,

            originalPrice:
              tier.originalPrice,

            currentPrice:
              tier.currentPrice,

            minimumPrice:
              tier.minimumPrice,

            platformCommissionRateBps:
              tier
                .platformCommissionRateBps,

            totalQuantity:
              tier.totalQuantity,

            soldQuantity:
              seesSales

                ? tier.soldQuantity

                : 0,

            reservedQuantity:
              seesSales

                ? tier.reservedQuantity

                : 0,

            availableQuantity:
              seesSales
                ? Math.max(
                  0,

                  tier.totalQuantity -
                  tier.soldQuantity -
                  tier.reservedQuantity,
                )
                : null,

            minimumPurchase:
              tier.minimumPurchase,

            maximumPurchase:
              tier.maximumPurchase,

            salesStartAt:
              tier.salesStartAt
                ?.toISOString() ??
              null,

            salesEndAt:
              tier.salesEndAt
                ?.toISOString() ??
              null,

            displayOrder:
              tier.displayOrder,

            stageNumber,

            status:
              tier.status,

            pricingStrategy:
              schedule
                ?.strategy ??
              "fixed_price",

            pricingStartAt:
              schedule
                ?.startAt
                ?.toISOString() ??
              null,

            pricingEndAt:
              schedule
                ?.endAt
                ?.toISOString() ??
              null,
          }
        },
      ),
  })
}
/**
 * Delete a draft (or rejected) event with no tickets sold or reserved, from
 * the app. Only the event's promoter or an admin. Published events can't be
 * deleted here; they are cancelled instead, which refunds buyers.
 */
export async function DELETE(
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
  } = await params

  // Role and ownership from the database, so revoked access applies now.
  const denied =
    await authorizeEventManager({
      userId:
        authenticatedUser.id,
      eventId,
      permission: "events.edit",
    })

  if (denied) {
    return mobileError(
      denied.error,
      denied.status,
    )
  }

  try {
    return mobileSuccess(
      await deleteDraftEvent(
        eventId,
      ),
    )
  } catch (error) {
    if (
      error instanceof
      DraftEventDeletionError
    ) {
      return mobileError(
        error.message,
        error.status,
      )
    }

    console.error(
      "Mobile draft event deletion failed:",
      error,
    )

    return mobileError(
      "event_deletion_failed",
      500,
    )
  }
}
