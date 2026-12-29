// api/promoter/events/[eventId]/ticket-stages
//
// The event's promoter (or an admin) chooses how prices work: TicketTock
// price drops (ticketStages off, the default) or rising stages (ticket types
// open one after another as each sells out). See lib/events/ticketStages.ts.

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
  authorizeEventManager,
} from "@/lib/events/authorizeEventManager"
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

export async function PATCH(
  request: Request,
  {
    params,
  }: RouteProps,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return NextResponse.json(
      { ok: false, error: "authentication_required" },
      { status: 401 },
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
    return NextResponse.json(
      { ok: false, error: "validation_failed" },
      { status: 422 },
    )
  }

  const denied =
    await authorizeEventManager({
      userId: session.user.id,
      eventId,
      permission: "prices.edit",
    })

  if (denied) {
    return NextResponse.json(
      { ok: false, error: denied.error },
      { status: denied.status },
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

  return NextResponse.json({
    ok: true,
    ticketStages:
      validation.data.ticketStages,
  })
}
