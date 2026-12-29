import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  PriceDropWaitError,
  applyScheduledPriceDrop,
} from "@/lib/pricing/applyScheduledPriceDrop"
import {
  ensurePriceDropScheduleIndexes,
} from "@/lib/pricing/ensurePriceDropScheduleIndexes"
import {
  RESALE_PRICE_DROP_SCOPES,
} from "@/types/price-drop"

import Event from "@/models/Event"
import PriceDropSchedule from "@/models/PriceDropSchedule"

export async function applyDuePriceDrops(
  limit = 200,
) {
  await dbConnect()

  // Once per process: lets TockTrade schedules sit beside ticket types'.
  try {
    await ensurePriceDropScheduleIndexes()
  } catch (error) {
    console.error(
      "Price-drop schedule index update failed:",
      error,
    )
  }

  let applied = 0
  let waiting = 0
  let unchanged = 0
  let failed = 0

  const attemptedScheduleIds:
    string[] = []

  // Rising-stages events don't drop prices.
  const stageEventIds =
    await Event.find({
      ticketStages: true,
    }).distinct("_id")

  for (
    let index = 0;
    index < limit;
    index += 1
  ) {
    const now =
      new Date()

    const schedule =
      await PriceDropSchedule.findOne({
        _id: {
          $nin:
            attemptedScheduleIds,
        },
        // Ticket types of rising-stages events wait; TockTrade listings
        // (no event on their schedule) always follow the seller's choice.
        $or: [
          {
            scope: {
              $in: [
                ...RESALE_PRICE_DROP_SCOPES,
              ],
            },
          },
          {
            scope: {
              $nin: [
                ...RESALE_PRICE_DROP_SCOPES,
              ],
            },
            eventId: {
              $nin:
                stageEventIds,
            },
          },
        ],
        status:
          "active",
        trigger: {
          $in: [
            "time",
            "time_or_inventory",
          ],
        },
        startAt: {
          $lte: now,
        },
        nextDropAt: {
          $lte: now,
        },
      })
        .select("_id")
        .sort({
          nextDropAt: 1,
        })
        .lean()

    if (!schedule) {
      break
    }

    const scheduleId =
      schedule._id.toString()

    attemptedScheduleIds.push(
      scheduleId,
    )

    try {
      const result =
        await applyScheduledPriceDrop(
          scheduleId,
        )

      if (result.applied) {
        applied += 1
      } else {
        unchanged += 1
      }

      attemptedScheduleIds.pop()
    } catch (error) {
      // A buyer is checking the listing out: try again next run.
      if (
        error instanceof
        PriceDropWaitError
      ) {
        waiting += 1
        continue
      }

      failed += 1

      console.error(
        `Scheduled price drop ${scheduleId} failed:`,
        error,
      )
    }
  }

  const completionResult =
    await PriceDropSchedule.updateMany(
      {
        status:
          "active",
        endAt: {
          $lte:
            new Date(),
        },
      },
      {
        $set: {
          status:
            "completed",
        },
        $unset: {
          nextDropAt:
            1,
        },
      },
    )

  return {
    applied,
    unchanged,
    waiting,
    failed,
    completed:
      completionResult.modifiedCount,
  }
}