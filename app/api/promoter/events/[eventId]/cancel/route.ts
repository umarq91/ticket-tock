// api/promoter/events/[eventId]/cancel
//
// GET  – how much a cancellation would refund (shown before confirming).
// POST – admins cancel straight away; promoters cancel straight away only
//        when nothing has been sold, otherwise their cancellation becomes a
//        request that pauses sales and waits for a TicketTock admin.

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
  eventHasPaidSales,
  getCancellationPreview,
  requestEventCancellation,
} from "@/lib/events/cancellationRequests"
import {
  can,
} from "@/lib/team/permissions"
import {
  authorizeEventAccess,
} from "@/lib/team/access"
import Event from "@/models/Event"

// Cancelling refunds every buyer through Stripe, one order at a time.
export const maxDuration = 300

interface CancelEventRouteProps {
  params: Promise<{
    eventId: string
  }>
}

const cancelEventSchema =
  z.object({
    reason: z
      .string()
      .trim()
      .min(3)
      .max(2000),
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

// Signed in, active, and either an admin or the event's own promoter. The
// role is read from the database, not the session, so revoked access takes
// effect straight away.
async function authorize(
  eventId: string,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return {
      error: errorResponse(
        "authentication_required",
        401,
      ),
    } as const
  }

  if (
    !Types.ObjectId.isValid(
      eventId,
    )
  ) {
    return {
      error: errorResponse(
        "invalid_event_id",
        400,
      ),
    } as const
  }

  // Admin, the owner, or a team member who may cancel and refund
  // (Cantina item 6).
  const authorized =
    await authorizeEventAccess({
      userId:
        session.user.id,
      eventId,
      permission:
        "refunds.manage",
    })

  if (!authorized.ok) {
    return {
      error: errorResponse(
        authorized.error,
        authorized.status,
      ),
    } as const
  }

  await dbConnect()

  const event =
    await Event.findById(eventId)
      .select("status")
      .lean()

  if (!event) {
    return {
      error: errorResponse(
        "event_not_found",
        404,
      ),
    } as const
  }

  return {
    userId:
      session.user.id,
    isAdmin:
      authorized.access.isAdmin,
    // Team members without "See money" get the order count, not amounts.
    seesMoney:
      can(
        authorized.access,
        "revenue.view",
      ),
    eventStatus:
      event.status,
  } as const
}

export async function GET(
  _request: Request,
  {
    params,
  }: CancelEventRouteProps,
) {
  const {
    eventId,
  } = await params

  const access =
    await authorize(eventId)

  if ("error" in access) {
    return access.error
  }

  const fullPreview =
    await getCancellationPreview(
      eventId,
    )

  const preview =
    access.seesMoney
      ? fullPreview
      : {
        ...fullPreview,
        totals: [],
      }

  return NextResponse.json({
    ok: true,
    preview,
    // Whether confirming cancels now or sends a request for approval.
    requiresApproval:
      !access.isAdmin &&
      access.eventStatus !== "cancelled" &&
      (
        preview.ordersToRefund > 0 ||
        preview.resaleOrdersToRefund > 0
      ),
  })
}

export async function POST(
  request: Request,
  {
    params,
  }: CancelEventRouteProps,
) {
  const {
    eventId,
  } = await params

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
    cancelEventSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return errorResponse(
      "reason_required",
      422,
    )
  }

  const access =
    await authorize(eventId)

  if ("error" in access) {
    return access.error
  }

  try {
    // Retrying refunds on an already cancelled event is always allowed: the
    // cancellation itself was already approved.
    if (
      !access.isAdmin &&
      access.eventStatus !== "cancelled" &&
      await eventHasPaidSales(eventId)
    ) {
      const request =
        await requestEventCancellation({
          eventId,
          requestedBy:
            access.userId,
          reason:
            validation.data.reason,
        })

      return NextResponse.json({
        ok: true,
        request,
      })
    }

    const summary =
      await cancelEvent({
        eventId,
        cancelledBy:
          access.userId,
        reason:
          validation.data.reason,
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
      "Event cancellation error:",
      error,
    )

    return errorResponse(
      "event_cancellation_failed",
      500,
    )
  }
}
