// api/promoter/events/[eventId]/resale

// Lets the event's promoter (or an admin) switch TicketTock Market resale on
// or off for one event. Switching off hides existing listings and blocks new
// listings and purchases; nothing is cancelled, so switching back on restores
// them.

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
  authorizeEventAccess,
} from "@/lib/team/access"
import Event from "@/models/Event"

interface ResaleRouteProps {
  params: Promise<{
    eventId: string
  }>
}

const resaleSchema =
  z.object({
    resaleEnabled:
      z.boolean(),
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

export async function PATCH(
  request: Request,
  {
    params,
  }: ResaleRouteProps,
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

  if (
    !Types.ObjectId.isValid(
      eventId,
    )
  ) {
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
    resaleSchema.safeParse(body)

  if (!validation.success) {
    return errorResponse(
      "validation_failed",
      422,
    )
  }

  await dbConnect()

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
    return errorResponse(
      authorized.error,
      authorized.status,
    )
  }

  const event =
    await Event.findById(eventId)
      .select("_id")
      .lean()

  if (!event) {
    return errorResponse(
      "event_not_found",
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

  return NextResponse.json({
    ok: true,
    ...update,
  })
}
