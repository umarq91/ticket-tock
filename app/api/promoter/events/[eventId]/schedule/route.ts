// api/promoter/events/[eventId]/schedule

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
  EventRescheduleError,
  rescheduleEvent,
} from "@/lib/events/rescheduleEvent"
import {
  authorizeEventAccess,
} from "@/lib/team/access"

interface ScheduleRouteProps {
  params: Promise<{
    eventId: string
  }>
}

const scheduleSchema =
  z.object({
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    salesStartAt: z.coerce.date(),
    salesEndAt: z.coerce.date(),
  })

function errorResponse(
  error: string,
  status: number,
  field?: string,
) {
  return NextResponse.json(
    {
      ok: false,
      error,
      field: field ?? null,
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
  }: ScheduleRouteProps,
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
    scheduleSchema.safeParse(body)

  if (!validation.success) {
    return errorResponse(
      "validation_failed",
      422,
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
    return errorResponse(
      authorized.error,
      authorized.status,
    )
  }

  try {
    const summary =
      await rescheduleEvent({
        eventId,
        schedule:
          validation.data,
      })

    return NextResponse.json({
      ok: true,
      summary,
    })
  } catch (error) {
    if (
      error instanceof
      EventRescheduleError
    ) {
      return errorResponse(
        error.code,
        error.status,
        error.field,
      )
    }

    console.error(
      "Event reschedule error:",
      error,
    )

    return errorResponse(
      "event_reschedule_failed",
      500,
    )
  }
}
