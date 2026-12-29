// lib/events/deleteDraftEvent.ts
//
// Deletes an event that never went on sale: a draft or a rejected event
// with no tickets sold or reserved. Used by the app's "Delete draft" button
// (api/mobile/promoter/events/[eventId] DELETE). Published events are never
// deleted here; promoters cancel those instead, which refunds buyers.

import "server-only"

import mongoose, {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import Event from "@/models/Event"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import TicketTier from "@/models/TicketTier"

const DELETABLE_STATUSES: ("draft" | "rejected")[] = [
  "draft",
  "rejected",
]

export class DraftEventDeletionError extends Error {
  status: number

  constructor(
    code: string,
    status: number,
  ) {
    super(code)
    this.status = status
  }
}

function hasSalesFilter(
  eventId: Types.ObjectId,
) {
  return {
    eventId,
    $or: [
      {
        soldQuantity: {
          $gt: 0,
        },
      },
      {
        reservedQuantity: {
          $gt: 0,
        },
      },
    ],
  }
}

export async function deleteDraftEvent(
  eventId: string,
) {
  await dbConnect()

  const event =
    await Event.findById(eventId)
      .select("_id promoterId status")
      .lean()

  if (!event) {
    throw new DraftEventDeletionError(
      "event_not_found",
      404,
    )
  }

  if (
    !(DELETABLE_STATUSES as string[]).includes(
      event.status,
    )
  ) {
    throw new DraftEventDeletionError(
      "event_not_draft",
      409,
    )
  }

  if (
    await TicketTier.exists(
      hasSalesFilter(event._id),
    )
  ) {
    throw new DraftEventDeletionError(
      "event_has_ticket_sales",
      409,
    )
  }

  const databaseSession =
    await mongoose.startSession()

  try {
    await databaseSession.withTransaction(
      async () => {
        // Re-check inside the transaction in case a sale started meanwhile.
        const tierBecameProtected =
          await TicketTier.findOne(
            hasSalesFilter(event._id),
          )
            .session(databaseSession)
            .select("_id")
            .lean()

        if (tierBecameProtected) {
          throw new DraftEventDeletionError(
            "event_has_ticket_sales",
            409,
          )
        }

        await PriceDropSchedule.deleteMany(
          {
            eventId: event._id,
          },
          {
            session: databaseSession,
          },
        )

        await TicketTier.deleteMany(
          {
            eventId: event._id,
          },
          {
            session: databaseSession,
          },
        )

        const result =
          await Event.deleteOne(
            {
              _id: event._id,
              promoterId: event.promoterId,
              status: {
                $in: DELETABLE_STATUSES,
              },
            },
            {
              session: databaseSession,
            },
          )

        if (result.deletedCount !== 1) {
          throw new DraftEventDeletionError(
            "event_deletion_conflict",
            409,
          )
        }
      },
    )
  } finally {
    await databaseSession.endSession()
  }

  return {
    deleted: true,
    eventId:
      event._id.toString(),
  }
}
