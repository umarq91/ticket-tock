// app/api/promoter/events/[eventId]/route.ts

import mongoose, {
  Types,
} from "mongoose"
import type {
  NextRequest,
} from "next/server"

import {
  auth,
} from "@/auth"
import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  authorizeEventAccess,
} from "@/lib/team/access"
import Event from "@/models/Event"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import TicketTier from "@/models/TicketTier"

interface EventRouteProps {
  params: Promise<{
    eventId: string
  }>
}

export async function DELETE(
  _request: NextRequest,
  {
    params,
  }: EventRouteProps,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return apiError(
      "authentication_required",
      401,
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
    return apiError(
      "invalid_event_id",
      400,
    )
  }

  await dbConnect()

  const event =
    await Event.findById(
      eventId,
    )
      .select(
        "_id promoterId",
      )
      .lean()

  if (!event) {
    return apiError(
      "event_not_found",
      404,
    )
  }

  // Admin, the owner, or a team member who may edit events (Cantina
  // item 6). From the database, so revoked access applies now.
  const authorized =
    await authorizeEventAccess({
      userId:
        session.user.id,
      eventId,
      permission:
        "events.edit",
    })

  if (!authorized.ok) {
    return apiError(
      authorized.error,
      authorized.status,
    )
  }

  const protectedTier =
    await TicketTier.findOne({
      eventId:
        event._id,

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
    })
      .select(
        "_id soldQuantity reservedQuantity",
      )
      .lean()

  if (protectedTier) {
    return apiError(
      "event_has_ticket_sales",
      409,
      {
        soldQuantity:
          protectedTier.soldQuantity,

        reservedQuantity:
          protectedTier.reservedQuantity,
      },
    )
  }

  const databaseSession =
    await mongoose.startSession()

  try {
    await databaseSession.withTransaction(
      async () => {
        const tierBecameProtected =
          await TicketTier.findOne({
            eventId:
              event._id,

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
          })
            .session(
              databaseSession,
            )
            .select("_id")
            .lean()

        if (
          tierBecameProtected
        ) {
          throw new Error(
            "event_has_ticket_sales",
          )
        }

        await PriceDropSchedule.deleteMany(
          {
            eventId:
              event._id,
          },
          {
            session:
              databaseSession,
          },
        )

        await TicketTier.deleteMany(
          {
            eventId:
              event._id,
          },
          {
            session:
              databaseSession,
          },
        )

        const deletionResult =
          await Event.deleteOne(
            {
              _id:
                event._id,

              promoterId:
                event.promoterId,
            },
            {
              session:
                databaseSession,
            },
          )

        if (
          deletionResult.deletedCount !==
          1
        ) {
          throw new Error(
            "event_deletion_conflict",
          )
        }
      },
    )

    return apiSuccess({
      deleted: true,
      eventId:
        event._id.toString(),
    })
  } catch (error) {
    const errorCode =
      error instanceof Error
        ? error.message
        : "event_deletion_failed"

    if (
      errorCode ===
      "event_has_ticket_sales"
    ) {
      return apiError(
        errorCode,
        409,
      )
    }

    console.error(
      "Event deletion error:",
      error,
    )

    return apiError(
      errorCode ===
        "event_deletion_conflict"
        ? errorCode
        : "event_deletion_failed",
      errorCode ===
        "event_deletion_conflict"
        ? 409
        : 500,
    )
  } finally {
    await databaseSession.endSession()
  }
}