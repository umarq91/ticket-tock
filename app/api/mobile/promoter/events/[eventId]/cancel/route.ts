// api/mobile/promoter/events/[eventId]/cancel

import {
  NextResponse,
} from "next/server"
import {
  z,
} from "zod"

import {
  authorizeEventManager,
} from "@/lib/events/authorizeEventManager"
import {
  cancelEvent,
  EventCancellationError,
} from "@/lib/events/cancelEvent"
import {
  eventHasPaidSales,
  requestEventCancellation,
} from "@/lib/events/cancellationRequests"
import Event from "@/models/Event"
import User from "@/models/User"
import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"
import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

export const dynamic =
  "force-dynamic"

export const runtime =
  "nodejs"

// Cancelling refunds every buyer through Stripe, one order at a time.
export const maxDuration = 300

interface RouteProps {
  params: Promise<{
    eventId: string
  }>
}

const cancelSchema =
  z.object({
    reason: z
      .string()
      .trim()
      .min(3)
      .max(2000),
  })

function respond(
  body: unknown,
  status = 200,
) {
  return NextResponse.json(
    body,
    {
      status,
      headers: mobileCorsHeaders,
    },
  )
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

/** Cancel an event and refund every buyer, from the app. */
export async function POST(
  request: Request,
  {
    params,
  }: RouteProps,
) {
  const user =
    await requireMobileUser(request)

  if (!user) {
    return respond(
      {
        ok: false,
        error: "authentication_required",
      },
      401,
    )
  }

  const {
    eventId,
  } = await params

  let body: unknown

  try {
    body = await request.json()
  } catch {
    return respond(
      {
        ok: false,
        error: "invalid_json",
      },
      400,
    )
  }

  const validation =
    cancelSchema.safeParse(body)

  if (!validation.success) {
    return respond(
      {
        ok: false,
        error: "reason_required",
      },
      422,
    )
  }

  const denied =
    await authorizeEventManager({
      userId: user.id,
      eventId,
      permission: "refunds.manage",
    })

  if (denied) {
    return respond(
      {
        ok: false,
        error: denied.error,
      },
      denied.status,
    )
  }

  try {
    // Promoters can't refund everyone on their own: with sales, their
    // cancellation becomes a request for a TicketTock admin to approve.
    const [
      account,
      event,
    ] = [
      await User.findById(user.id)
        .select("role")
        .lean(),
      await Event.findById(eventId)
        .select("status")
        .lean(),
    ]

    if (
      account?.role !== "admin" &&
      event?.status !== "cancelled" &&
      await eventHasPaidSales(eventId)
    ) {
      const request =
        await requestEventCancellation({
          eventId,
          requestedBy: user.id,
          reason:
            validation.data.reason,
        })

      return respond({
        ok: true,
        request,
      })
    }

    const summary =
      await cancelEvent({
        eventId,
        cancelledBy: user.id,
        reason: validation.data.reason,
      })

    return respond({
      ok: true,
      summary,
    })
  } catch (error) {
    if (
      error instanceof
      EventCancellationError
    ) {
      return respond(
        {
          ok: false,
          error: error.code,
        },
        error.status,
      )
    }

    console.error(
      "Mobile event cancellation error:",
      error,
    )

    return respond(
      {
        ok: false,
        error: "event_cancellation_failed",
      },
      500,
    )
  }
}
