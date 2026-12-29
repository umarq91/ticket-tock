// lib/events/saveTicketsRemainingSetting.ts
//
// Saves whether buyers see how many tickets are left (Cantina build list
// item 5). Shared by the website and app routes; the caller signs the
// person in, this checks they manage the event.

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
  TICKETS_REMAINING_DISPLAYS,
  type TicketsRemainingDisplay,
} from "@/lib/events/ticketsRemaining"
import Event from "@/models/Event"

export const ticketsRemainingSchema =
  z.object({
    display:
      z.enum(
        TICKETS_REMAINING_DISPLAYS as [
          TicketsRemainingDisplay,
          ...TicketsRemainingDisplay[],
        ],
      ),

    // Only for "low": show "Few left" at or under this many tickets.
    lowThreshold:
      z.number()
        .int()
        .min(1)
        .max(1000)
        .optional(),
  })

export async function saveTicketsRemainingSetting({
  userId,
  eventId,
  body,
}: {
  userId: string
  eventId: string
  body: unknown
}): Promise<
  | {
    ok: true
    display: TicketsRemainingDisplay
    lowThreshold: number | null
  }
  | {
    ok: false
    error: string
    status: number
  }
> {
  const validation =
    ticketsRemainingSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return {
      ok: false,
      error: "validation_failed",
      status: 422,
    }
  }

  // Active admin, or the active promoter who owns the event.
  const denied =
    await authorizeEventManager({
      userId,
      eventId,
      permission: "events.edit",
    })

  if (denied) {
    return {
      ok: false,
      ...denied,
    }
  }

  await dbConnect()

  const lowThreshold =
    validation.data.display === "low"
      ? validation.data.lowThreshold ??
      null
      : null

  const result =
    await Event.updateOne(
      {
        _id: eventId,
      },
      {
        $set: {
          ticketsRemainingDisplay:
            validation.data.display,
          ticketsRemainingLowThreshold:
            lowThreshold,
        },
      },
    )

  if (result.matchedCount === 0) {
    return {
      ok: false,
      error: "event_not_found",
      status: 404,
    }
  }

  return {
    ok: true,
    display:
      validation.data.display,
    lowThreshold,
  }
}
