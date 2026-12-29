import mongoose, {
  Types,
} from "mongoose"

import {
  NextResponse,
} from "next/server"

import {
  calculateNextDropAt,
} from "@/lib/pricing/calculateNextDropAt"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  validateEventForSubmission,
} from "@/lib/events/validateEventForSubmission"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import {
  eventReviewSchema,
} from "@/lib/validation/eventReview"

import Event from "@/models/Event"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import TicketTier from "@/models/TicketTier"
import { syncNotifications } from "@/lib/notifications/sync"

export const runtime =
  "nodejs"

interface RouteProps {
  params: Promise<{
    eventId: string
  }>
}

function jsonResponse(
  body: unknown,
  status = 200,
) {
  return NextResponse.json(
    body,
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
  request: Request,
  {
    params,
  }: RouteProps,
) {
  const mobileUser =
    await requireMobileUser(
      request,
    )

  if (!mobileUser) {
    return jsonResponse(
      {
        success: false,
        error:
          "authentication_required",
      },
      401,
    )
  }

  if (
    mobileUser.role !==
    "admin"
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "access_denied",
      },
      403,
    )
  }

  const {
    eventId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      eventId,
    )
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_event_id",
      },
      400,
    )
  }

  let requestBody: unknown

  try {
    requestBody =
      await request.json()
  } catch {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_json",
      },
      400,
    )
  }

  const validationResult =
    eventReviewSchema.safeParse(
      requestBody,
    )

  if (
    !validationResult.success
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "validation_failed",

        details:
          validationResult.error
            .flatten(),
      },
      422,
    )
  }

  try {
    await dbConnect()

    const event =
      await Event.findById(
        eventId,
      )

    if (!event) {
      return jsonResponse(
        {
          success: false,
          error:
            "event_not_found",
        },
        404,
      )
    }

    if (
      event.status !==
      "pending_review"
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            "event_not_pending_review",
        },
        409,
      )
    }

    const review =
      validationResult.data

    if (
      review.decision ===
      "reject"
    ) {
      event.status =
        "rejected"

      event.reviewedAt =
        new Date()

      event.reviewedBy =
        new Types.ObjectId(
          mobileUser.id,
        )

      event.rejectionReason =
        review.reason

      await event.save()
      await syncNotifications("event", event._id)

      return jsonResponse({
        success: true,

        event: {
          id:
            event._id
              .toString(),

          status:
            event.status,

          rejectionReason:
            event.rejectionReason,
        },
      })
    }

    const submissionValidation =
      await validateEventForSubmission(
        event,
      )

    if (
      !submissionValidation.valid
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            "event_no_longer_valid",

          issues:
            submissionValidation
              .issues,
        },
        422,
      )
    }

    const databaseSession =
      await mongoose.startSession()

    try {
      await databaseSession
        .withTransaction(
          async () => {
            const reviewEvent =
              await Event.findOne({
                _id:
                  event._id,

                status:
                  "pending_review",
              }).session(
                databaseSession,
              )

            if (!reviewEvent) {
              throw new Error(
                "event_review_conflict",
              )
            }

            const now =
              new Date()

            if (
              reviewEvent.startsAt <=
              now
            ) {
              throw new Error(
                "event_start_must_be_future",
              )
            }

            const tiers =
              await TicketTier.find({
                eventId:
                  reviewEvent._id,
              }).session(
                databaseSession,
              )

            if (
              tiers.length === 0
            ) {
              throw new Error(
                "ticket_tier_required",
              )
            }

            for (
              const tier of
              tiers
            ) {
              tier.status =
                tier.totalQuantity <=
                tier.soldQuantity +
                  tier.reservedQuantity
                  ? "sold_out"
                  : "active"

              await tier.save({
                session:
                  databaseSession,
              })
            }

            const schedules =
              await PriceDropSchedule
                .find({
                  eventId:
                    reviewEvent._id,
                })
                .session(
                  databaseSession,
                )

            for (
              const schedule of
              schedules
            ) {
              if (
                schedule.endAt <=
                now
              ) {
                throw new Error(
                  "pricing_schedule_already_ended",
                )
              }

              schedule.status =
                "active"

              if (
                (
                  schedule.trigger ===
                    "time" ||
                  schedule.trigger ===
                    "time_or_inventory"
                ) &&
                !schedule.nextDropAt &&
                schedule.intervalMinutes
              ) {
                schedule.nextDropAt =
                  calculateNextDropAt({
                    from:
                      schedule.startAt,

                    intervalMinutes:
                      schedule
                        .intervalMinutes,

                    endAt:
                      schedule.endAt,
                  }) ??
                  undefined
              }

              await schedule.save({
                session:
                  databaseSession,
              })
            }

            reviewEvent.status =
              "published"

            reviewEvent.publishedAt =
              now

            reviewEvent.reviewedAt =
              now

            reviewEvent.reviewedBy =
              new Types.ObjectId(
                mobileUser.id,
              )

            reviewEvent
              .rejectionReason =
              null

            await reviewEvent.save({
              session:
                databaseSession,
            })
          },
        )

      await syncNotifications("event", event._id)

      return jsonResponse({
        success: true,

        event: {
          id:
            event._id
              .toString(),

          status:
            "published",
        },
      })
    } catch (error) {
      const errorCode =
        error instanceof Error
          ? error.message
          : "event_approval_failed"

      console.error(
        "Mobile event approval failed:",
        error,
      )

      const knownErrors =
        new Set([
          "event_review_conflict",
          "event_start_must_be_future",
          "ticket_tier_required",
          "pricing_schedule_already_ended",
        ])

      return jsonResponse(
        {
          success: false,

          error:
            knownErrors.has(
              errorCode,
            )
              ? errorCode
              : "event_approval_failed",
        },
        409,
      )
    } finally {
      await databaseSession
        .endSession()
    }
  } catch (error) {
    console.error(
      "Mobile event review failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "event_review_failed",
      },
      500,
    )
  }
}