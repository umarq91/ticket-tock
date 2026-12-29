// api/mobile/promoter/events/[eventId]/ticket-stages
//
// App version of the price-mode switch: TicketTock price drops (default) or
// rising stages. See lib/events/ticketStages.ts.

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
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"
import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"
import {
  resumeEventPriceDrops,
} from "@/lib/pricing/resumeEventPriceDrops"
import Event from "@/models/Event"

interface RouteProps {
  params: Promise<{
    eventId: string
  }>
}

const schema =
  z.object({
    ticketStages:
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
  const user =
    await requireMobileUser(request)

  if (!user) {
    return respond(
      { ok: false, error: "authentication_required" },
      401,
    )
  }

  const {
    eventId,
  } = await params

  const validation =
    schema.safeParse(
      await request.json().catch(() => null),
    )

  if (!validation.success) {
    return respond(
      { ok: false, error: "validation_failed" },
      422,
    )
  }

  const denied =
    await authorizeEventManager({
      userId: user.id,
      eventId,
      permission: "prices.edit",
    })

  if (denied) {
    return respond(
      { ok: false, error: denied.error },
      denied.status,
    )
  }

  await dbConnect()

  await Event.updateOne(
    { _id: eventId },
    { $set: { ticketStages: validation.data.ticketStages } },
  )

  if (!validation.data.ticketStages) {
    await resumeEventPriceDrops(eventId)
  }

  return respond({
    ok: true,
    ticketStages:
      validation.data.ticketStages,
  })
}
