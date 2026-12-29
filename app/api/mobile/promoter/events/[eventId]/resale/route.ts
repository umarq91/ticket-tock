// api/mobile/promoter/events/[eventId]/resale

// The app's version of api/promoter/events/[eventId]/resale: the event's
// promoter (or an admin) switches TicketTock Market resale on or off, or
// answers the football question for a sports event. Same rules as the
// website; nothing is cancelled when resale is switched off.

import {
  NextResponse,
} from "next/server"
import {
  z,
} from "zod"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  authorizeEventManager,
} from "@/lib/events/authorizeEventManager"
import {
  RESALE_ENABLED,
} from "@/lib/features"
import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"
import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"
import Event from "@/models/Event"

export const dynamic =
  "force-dynamic"

export const runtime =
  "nodejs"

interface RouteProps {
  params: Promise<{
    eventId: string
  }>
}

const resaleSchema =
  z.object({
    resaleEnabled:
      z.boolean(),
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

export async function PATCH(
  request: Request,
  {
    params,
  }: RouteProps,
) {
  // The setting only matters where the Market is on (staging today).
  if (!RESALE_ENABLED) {
    return respond(
      {
        ok: false,
        error: "resale_not_available",
      },
      404,
    )
  }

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
    resaleSchema.safeParse(body)

  if (!validation.success) {
    return respond(
      {
        ok: false,
        error: "validation_failed",
      },
      422,
    )
  }

  // Active admin, or the active promoter who owns the event (from the
  // database, so revoked access applies now).
  const denied =
    await authorizeEventManager({
      userId: user.id,
      eventId,
      permission: "events.edit",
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

  await dbConnect()

  const event =
    await Event.findById(eventId)
      .select("_id")
      .lean()

  if (!event) {
    return respond(
      {
        ok: false,
        error: "event_not_found",
      },
      404,
    )
  }

  const update = {
    resaleEnabled:
      validation.data.resaleEnabled,
  }

  await Event.updateOne(
    {
      _id:
        event._id,
    },
    {
      $set:
        update,
    },
  )

  return respond({
    ok: true,
    ...update,
  })
}
