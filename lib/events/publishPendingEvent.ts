// lib/events/publishPendingEvent.ts

import mongoose, {
  Types,
} from "mongoose"

import {
  calculateNextDropAt,
} from "@/lib/pricing/calculateNextDropAt"
import Event from "@/models/Event"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import TicketTier from "@/models/TicketTier"
import { syncNotifications } from "@/lib/notifications/sync"

/**
 * Publishes an event that is in "pending_review": activates its ticket tiers
 * and price-drop schedules and marks it published, all in one transaction.
 *
 * Used both when an admin approves an event by hand and when an event from an
 * admin or an approved promoter is published automatically on submission.
 *
 * Throws an Error whose message is one of: event_review_conflict,
 * event_start_must_be_future, ticket_tier_required,
 * pricing_schedule_already_ended. Nothing is changed when it throws.
 */
export async function publishPendingEvent({
  eventId,
  publishedBy,
}: {
  eventId: Types.ObjectId | string
  publishedBy: string
}) {
  const databaseSession =
    await mongoose.startSession()

  try {
    await databaseSession.withTransaction(
      async () => {
        const reviewEvent =
          await Event.findOne({
            _id: eventId,
            status: "pending_review",
          }).session(
            databaseSession,
          )

        if (!reviewEvent) {
          throw new Error(
            "event_review_conflict",
          )
        }

        const now = new Date()

        if (reviewEvent.startsAt <= now) {
          throw new Error(
            "event_start_must_be_future",
          )
        }

        const tiers =
          await TicketTier.find({
            eventId: reviewEvent._id,
          }).session(
            databaseSession,
          )

        if (tiers.length === 0) {
          throw new Error(
            "ticket_tier_required",
          )
        }

        for (const tier of tiers) {
          tier.status =
            tier.totalQuantity <=
            tier.soldQuantity +
              tier.reservedQuantity
              ? "sold_out"
              : "active"

          await tier.save({
            session: databaseSession,
          })
        }

        const schedules =
          await PriceDropSchedule.find({
            eventId: reviewEvent._id,
          }).session(
            databaseSession,
          )

        for (const schedule of schedules) {
          if (schedule.endAt <= now) {
            throw new Error(
              "pricing_schedule_already_ended",
            )
          }

          schedule.status = "active"

          if (
            (
              schedule.trigger === "time" ||
              schedule.trigger ===
                "time_or_inventory"
            ) &&
            !schedule.nextDropAt &&
            schedule.intervalMinutes
          ) {
            schedule.nextDropAt =
              calculateNextDropAt({
                from: schedule.startAt,
                intervalMinutes:
                  schedule.intervalMinutes,
                endAt: schedule.endAt,
              }) ?? undefined
          }

          await schedule.save({
            session: databaseSession,
          })
        }

        reviewEvent.status = "published"
        reviewEvent.publishedAt = now
        reviewEvent.reviewedAt = now
        reviewEvent.reviewedBy =
          new Types.ObjectId(publishedBy)
        reviewEvent.rejectionReason = null

        await reviewEvent.save({
          session: databaseSession,
        })
      },
    )
  } finally {
    await databaseSession.endSession()
  }

  await syncNotifications("event", eventId)
}
