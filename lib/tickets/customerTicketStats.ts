// lib/tickets/customerTicketStats.ts
//
// The numbers on a customer's dashboard (website and app). A ticket only
// counts as active while its event hasn't ended (its end, or its start when
// it has no end), the same rule My tickets uses to move a ticket to "Past
// events". Before, a ticket for an event that was over still showed as
// "You have 2 tickets" while My tickets showed none upcoming.

import "server-only"

import {
  Types,
} from "mongoose"

import {
  otherAppOnSaleFilter,
} from "@/lib/commerce/otherAppCutoffs"
import {
  EXTERNAL_RESALE_ENABLED,
} from "@/lib/features"
import Event from "@/models/Event"
import ExternalResaleListing from "@/models/ExternalResaleListing"
import Ticket from "@/models/Ticket"

export interface CustomerTicketStats {
  activeTickets: number
  upcomingEvents: number
  // Both kinds: TicketTock tickets and tickets from other apps.
  listedForResale: number
  // Of those, how many are from other apps.
  listedFromOtherApps: number
  // When the soonest upcoming event the customer has a ticket for starts,
  // and its time zone, for "Next: Sat 13 Dec" on the dashboard.
  nextEvent: {
    startsAt: string
    timezone: string
  } | null
}

export async function getCustomerTicketStats(
  customerId: string,
  now: Date = new Date(),
): Promise<CustomerTicketStats> {
  if (!Types.ObjectId.isValid(customerId)) {
    return {
      activeTickets: 0,
      upcomingEvents: 0,
      listedForResale: 0,
      listedFromOtherApps: 0,
      nextEvent: null,
    }
  }

  const [
    tickets,
    listedFromOtherApps,
  ] = await Promise.all([
    Ticket.find({
      customerId:
        new Types.ObjectId(customerId),
      status: {
        $in: [
          "active",
          "listed_for_resale",
        ],
      },
    })
      .select("eventId status")
      .lean(),

    // Other-app tickets this person is selling that buyers can still buy
    // (the same ones TockTrade shows).
    EXTERNAL_RESALE_ENABLED
      ? ExternalResaleListing.countDocuments({
        sellerId:
          new Types.ObjectId(customerId),
        status: "active",
        ...otherAppOnSaleFilter(now),
      })
      : Promise.resolve(0),
  ])

  const eventIds = [
    ...new Set(
      tickets.map((ticket) =>
        ticket.eventId.toString(),
      ),
    ),
  ]

  const events =
    eventIds.length > 0
      ? await Event.find({
        _id: {
          $in: eventIds,
        },
      })
        .select("startsAt endsAt timezone")
        .lean()
      : []

  const notOver =
    new Set<string>()

  let upcomingEvents = 0

  let nextEvent:
    CustomerTicketStats["nextEvent"] =
    null

  for (const event of events) {
    const end =
      event.endsAt ??
      event.startsAt

    if (end && new Date(end) > now) {
      notOver.add(event._id.toString())
    }

    if (
      event.startsAt &&
      new Date(event.startsAt) > now
    ) {
      upcomingEvents += 1

      if (
        !nextEvent ||
        new Date(event.startsAt) <
        new Date(nextEvent.startsAt)
      ) {
        nextEvent = {
          startsAt:
            new Date(event.startsAt).toISOString(),
          timezone:
            event.timezone ||
            "America/Mexico_City",
        }
      }
    }
  }

  const current =
    tickets.filter((ticket) =>
      notOver.has(
        ticket.eventId.toString(),
      ),
    )

  return {
    activeTickets:
      current.length,
    upcomingEvents,
    listedForResale:
      current.filter(
        (ticket) =>
          ticket.status ===
          "listed_for_resale",
      ).length +
      listedFromOtherApps,
    listedFromOtherApps,
    nextEvent,
  }
}
