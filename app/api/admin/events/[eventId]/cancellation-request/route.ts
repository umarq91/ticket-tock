// api/admin/events/[eventId]/cancellation-request
//
// An admin approves a promoter's cancellation request (which cancels the
// event and refunds every buyer) or rejects it (which puts the event back
// on sale).

import {
  Types,
} from "mongoose"
import {
  NextResponse,
} from "next/server"
import {
  z,
} from "zod"

import {
  auth,
} from "@/auth"
import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  cancelEvent,
  EventCancellationError,
} from "@/lib/events/cancelEvent"
import {
  rejectEventCancellationRequest,
} from "@/lib/events/cancellationRequests"
import Event from "@/models/Event"
import User from "@/models/User"

export const maxDuration = 300

const decisionSchema =
  z.object({
    action: z.enum([
      "approve",
      "reject",
    ]),
  })

function errorResponse(
  error: string,
  status: number,
) {
  return NextResponse.json(
    {
      ok: false,
      error,
    },
    {
      status,
    },
  )
}

export async function POST(
  request: Request,
  {
    params,
  }: {
    params: Promise<{
      eventId: string
    }>
  },
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return errorResponse(
      "authentication_required",
      401,
    )
  }

  const {
    eventId,
  } = await params

  if (!Types.ObjectId.isValid(eventId)) {
    return errorResponse(
      "invalid_event_id",
      400,
    )
  }

  let body: unknown

  try {
    body = await request.json()
  } catch {
    return errorResponse(
      "invalid_json",
      400,
    )
  }

  const validation =
    decisionSchema.safeParse(body)

  if (!validation.success) {
    return errorResponse(
      "invalid_action",
      422,
    )
  }

  await dbConnect()

  // Admin only, checked against the database.
  const user =
    await User.findById(
      session.user.id,
    )
      .select("role accountStatus")
      .lean()

  if (
    !user ||
    user.role !== "admin" ||
    user.accountStatus !== "active"
  ) {
    return errorResponse(
      "access_denied",
      403,
    )
  }

  const event =
    await Event.findById(eventId)
      .select(
        "cancellationRequestedAt cancellationRequestReason",
      )
      .lean()

  if (!event) {
    return errorResponse(
      "event_not_found",
      404,
    )
  }

  if (!event.cancellationRequestedAt) {
    return errorResponse(
      "no_cancellation_request",
      409,
    )
  }

  try {
    if (validation.data.action === "reject") {
      const result =
        await rejectEventCancellationRequest(
          eventId,
        )

      return NextResponse.json({
        ok: true,
        ...result,
      })
    }

    const summary =
      await cancelEvent({
        eventId,
        cancelledBy:
          session.user.id,
        reason:
          event.cancellationRequestReason ??
          "Cancelled by the promoter",
      })

    return NextResponse.json({
      ok: true,
      summary,
    })
  } catch (error) {
    if (
      error instanceof
      EventCancellationError
    ) {
      return errorResponse(
        error.code,
        error.status,
      )
    }

    console.error(
      "Cancellation request decision failed:",
      error,
    )

    return errorResponse(
      "event_cancellation_failed",
      500,
    )
  }
}
