// api/mobile/promoter/events/[eventId]/schedule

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
  EventRescheduleError,
  rescheduleEvent,
} from "@/lib/events/rescheduleEvent"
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

interface RouteProps {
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

/** Change an event's dates from the app (same rules as the website). */
export async function PATCH(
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
    scheduleSchema.safeParse(body)

  if (!validation.success) {
    return respond(
      {
        ok: false,
        error: "validation_failed",
      },
      422,
    )
  }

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

  try {
    const summary =
      await rescheduleEvent({
        eventId,
        schedule: validation.data,
      })

    return respond({
      ok: true,
      summary,
    })
  } catch (error) {
    if (
      error instanceof
      EventRescheduleError
    ) {
      return respond(
        {
          ok: false,
          error: error.code,
          field: error.field ?? null,
        },
        error.status,
      )
    }

    console.error(
      "Mobile event reschedule error:",
      error,
    )

    return respond(
      {
        ok: false,
        error: "event_reschedule_failed",
      },
      500,
    )
  }
}
