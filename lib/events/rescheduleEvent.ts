// lib/events/rescheduleEvent.ts

import "server-only"

import mongoose, {
  Types,
} from "mongoose"

import {
  calculateSettlementEligibility,
} from "@/lib/commerce/calculateSettlementEligibility"
import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  sendEventRescheduledEmail,
  type EmailLocale,
} from "@/lib/email"
import Event, {
  type EventStatus,
} from "@/models/Event"
import LedgerEntry from "@/models/LedgerEntry"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import ResellerPayout from "@/models/ResellerPayout"
import Ticket from "@/models/Ticket"
import TicketTier from "@/models/TicketTier"
import User from "@/models/User"
import { rescheduleSubjectId } from "@/lib/notifications/subjects/platformRules"
import { syncNotifications } from "@/lib/notifications/sync"

export class EventRescheduleError extends Error {
  constructor(
    public code: string,
    public status: number,
    public field?: string,
  ) {
    super(code)
  }
}

export interface EventScheduleInput {
  startsAt: Date
  endsAt: Date
  salesStartAt: Date
  salesEndAt: Date
}

export interface EventRescheduleSummary {
  eventDateChanged: boolean
  ticketTiersAdjusted: number
  priceDropsAdjusted: number
  emailsSent: number
}

const EDITABLE_STATUSES: EventStatus[] = [
  "draft",
  "pending_review",
  "rejected",
  "published",
  "paused",
]

const OPEN_SCHEDULE_STATUSES = [
  "draft",
  "scheduled",
  "active",
  "paused",
] as const

function sameTime(
  first: Date | null | undefined,
  second: Date | null | undefined,
) {
  return (
    (first?.getTime() ?? null) ===
    (second?.getTime() ?? null)
  )
}

/**
 * Checks the four dates with the same rules as creating an event. Throws an
 * EventRescheduleError naming the field to fix.
 */
export function validateEventSchedule(
  schedule: EventScheduleInput,
  now = new Date(),
) {
  if (schedule.startsAt <= now) {
    throw new EventRescheduleError(
      "event_start_in_past",
      422,
      "startsAt",
    )
  }

  if (schedule.endsAt <= schedule.startsAt) {
    throw new EventRescheduleError(
      "event_end_before_start",
      422,
      "endsAt",
    )
  }

  if (schedule.salesEndAt <= now) {
    throw new EventRescheduleError(
      "sales_end_in_past",
      422,
      "salesEndAt",
    )
  }

  if (
    schedule.salesEndAt <=
    schedule.salesStartAt
  ) {
    throw new EventRescheduleError(
      "sales_end_before_start",
      422,
      "salesEndAt",
    )
  }

  // Sales may run until the event ends (Cantina item 2).
  if (
    schedule.salesEndAt >
    schedule.endsAt
  ) {
    throw new EventRescheduleError(
      "sales_end_after_event_end",
      422,
      "salesEndAt",
    )
  }
}

function emailLocale(
  sourceLocale: string,
): EmailLocale {
  if (sourceLocale === "en") {
    return "en"
  }

  if (sourceLocale === "pt-BR") {
    return "pt-BR"
  }

  return "es"
}

/**
 * Changes an event's dates and keeps everything that depends on them in
 * line, in one transaction:
 * - ticket types' sales windows move with the event's sales window (a window
 *   that matched the old one moves to the new one; others are kept inside);
 * - price-drop schedules are shortened if they would run past the end of
 *   sales;
 * - doors-open time moves by the same amount as the start time;
 * - promoter payouts and resale payouts, which become available 5 days after
 *   the event ends, move with the new end date, so nobody is paid before the
 *   event happens.
 * Ticket holders are emailed when a published event's date or time changes.
 */
export async function rescheduleEvent({
  eventId,
  schedule,
}: {
  eventId: string
  schedule: EventScheduleInput
}): Promise<EventRescheduleSummary> {
  if (!Types.ObjectId.isValid(eventId)) {
    throw new EventRescheduleError(
      "invalid_request",
      400,
    )
  }

  validateEventSchedule(schedule)

  await dbConnect()

  const event =
    await Event.findById(eventId)

  if (!event) {
    throw new EventRescheduleError(
      "event_not_found",
      404,
    )
  }

  if (
    !EDITABLE_STATUSES.includes(
      event.status,
    )
  ) {
    throw new EventRescheduleError(
      "event_dates_not_editable",
      409,
    )
  }

  const old = {
    startsAt: event.startsAt,
    endsAt: event.endsAt ?? null,
    salesStartAt: event.salesStartAt ?? null,
    salesEndAt: event.salesEndAt ?? null,
  }

  const eventDateChanged =
    !sameTime(old.startsAt, schedule.startsAt) ||
    !sameTime(old.endsAt, schedule.endsAt)

  const summary: EventRescheduleSummary = {
    eventDateChanged,
    ticketTiersAdjusted: 0,
    priceDropsAdjusted: 0,
    emailsSent: 0,
  }

  const databaseSession =
    await mongoose.startSession()

  try {
    await databaseSession.withTransaction(
      async () => {
        summary.ticketTiersAdjusted = 0
        summary.priceDropsAdjusted = 0

        const current =
          await Event.findById(eventId)
            .session(databaseSession)

        if (!current) {
          throw new EventRescheduleError(
            "event_not_found",
            404,
          )
        }

        // Ticket types: follow the event's sales window.
        const tiers =
          await TicketTier.find({
            eventId: current._id,
          }).session(databaseSession)

        for (const tier of tiers) {
          let tierStart =
            tier.salesStartAt ?? null

          let tierEnd =
            tier.salesEndAt ?? null

          if (
            tierStart &&
            sameTime(tierStart, old.salesStartAt)
          ) {
            tierStart = schedule.salesStartAt
          }

          if (
            tierEnd &&
            sameTime(tierEnd, old.salesEndAt)
          ) {
            tierEnd = schedule.salesEndAt
          }

          if (
            tierStart &&
            tierStart < schedule.salesStartAt
          ) {
            tierStart = schedule.salesStartAt
          }

          if (
            tierStart &&
            tierStart > schedule.salesEndAt
          ) {
            tierStart = schedule.salesStartAt
          }

          if (
            tierEnd &&
            tierEnd > schedule.salesEndAt
          ) {
            tierEnd = schedule.salesEndAt
          }

          const effectiveStart =
            tierStart ?? schedule.salesStartAt

          const effectiveEnd =
            tierEnd ?? schedule.salesEndAt

          if (effectiveEnd <= effectiveStart) {
            throw new EventRescheduleError(
              "ticket_tier_window_conflict",
              409,
              "salesEndAt",
            )
          }

          if (
            !sameTime(tierStart, tier.salesStartAt) ||
            !sameTime(tierEnd, tier.salesEndAt)
          ) {
            tier.salesStartAt = tierStart
            tier.salesEndAt = tierEnd

            await tier.save({
              session: databaseSession,
            })

            summary.ticketTiersAdjusted += 1
          }
        }

        // Price drops: never run past the end of sales.
        const schedules =
          await PriceDropSchedule.find({
            eventId: current._id,
            status: {
              $in: OPEN_SCHEDULE_STATUSES,
            },
          }).session(databaseSession)

        for (const priceDrop of schedules) {
          let changed = false

          if (
            priceDrop.endAt >
            schedule.salesEndAt
          ) {
            priceDrop.endAt =
              schedule.salesEndAt
            changed = true
          }

          if (
            priceDrop.status !== "active" &&
            priceDrop.startAt <
              schedule.salesStartAt
          ) {
            priceDrop.startAt =
              schedule.salesStartAt
            changed = true
          }

          if (
            priceDrop.endAt <=
            priceDrop.startAt
          ) {
            throw new EventRescheduleError(
              "pricing_schedule_conflict",
              409,
              "salesEndAt",
            )
          }

          if (
            priceDrop.nextDropAt &&
            priceDrop.nextDropAt >
              priceDrop.endAt
          ) {
            priceDrop.nextDropAt =
              undefined
            changed = true
          }

          if (changed) {
            await priceDrop.save({
              session: databaseSession,
            })

            summary.priceDropsAdjusted += 1
          }
        }

        // Payouts follow the event's end.
        const oldEnd =
          old.endsAt ?? old.startsAt

        if (
          !sameTime(oldEnd, schedule.endsAt)
        ) {
          const oldEligibleAt =
            calculateSettlementEligibility({
              eventEndAt: oldEnd,
            })

          const newEligibleAt =
            calculateSettlementEligibility({
              eventEndAt: schedule.endsAt,
            })

          await LedgerEntry.updateMany(
            {
              eventId: current._id,
              settlementId: null,
              availableAt: oldEligibleAt,
            },
            {
              $set: {
                availableAt: newEligibleAt,
              },
            },
            {
              session: databaseSession,
            },
          )

          await ResellerPayout.updateMany(
            {
              eventId: current._id,
              status: {
                $in: [
                  "pending",
                  "eligible",
                ],
              },
              eligibleAt: oldEligibleAt,
            },
            {
              $set: {
                eligibleAt: newEligibleAt,
              },
            },
            {
              session: databaseSession,
            },
          )
        }

        // Doors open: keep the same gap before the start.
        if (current.doorsOpenAt) {
          const shift =
            schedule.startsAt.getTime() -
            old.startsAt.getTime()

          current.doorsOpenAt =
            new Date(
              current.doorsOpenAt.getTime() +
              shift,
            )
        }

        current.startsAt = schedule.startsAt
        current.endsAt = schedule.endsAt
        current.salesStartAt = schedule.salesStartAt
        current.salesEndAt = schedule.salesEndAt

        await current.save({
          session: databaseSession,
        })
      },
    )
  } finally {
    await databaseSession.endSession()
  }

  // Before the emails, which go out one at a time.
  if (!sameTime(old.startsAt, schedule.startsAt)) {
    await syncNotifications("event_reschedule", rescheduleSubjectId(event._id, schedule.startsAt))
  }

  if (
    eventDateChanged &&
    event.status === "published"
  ) {
    const sourceContent =
      event.sourceLocale === "en"
        ? event.content?.en
        : event.sourceLocale === "pt-BR"
          ? event.content?.pt
          : event.content?.es

    summary.emailsSent =
      await emailTicketHolders({
        eventId: event._id,
        eventTitle:
          sourceContent?.title ??
          "Ticket-Tock",
        startsAt: schedule.startsAt,
        timezone: event.timezone,
        venueName:
          event.location?.venueName ??
          "",
        locale:
          emailLocale(event.sourceLocale),
      })
  }

  return summary
}

async function emailTicketHolders({
  eventId,
  eventTitle,
  startsAt,
  timezone,
  venueName,
  locale,
}: {
  eventId: Types.ObjectId
  eventTitle: string
  startsAt: Date
  timezone: string
  venueName: string
  locale: EmailLocale
}) {
  const customerIds =
    await Ticket.distinct(
      "customerId",
      {
        eventId,
        status: {
          $in: [
            "active",
            "listed_for_resale",
            "refund_requested",
          ],
        },
      },
    )

  if (customerIds.length === 0) {
    return 0
  }

  const customers =
    await User.find({
      _id: {
        $in: customerIds,
      },
    })
      .select("name email")
      .lean()

  const newDate =
    new Intl.DateTimeFormat(
      locale === "es"
        ? "es-MX"
        : locale,
      {
        dateStyle: "full",
        timeStyle: "short",
        timeZone: timezone,
      },
    ).format(startsAt)

  let sent = 0

  for (const customer of customers) {
    if (!customer.email) {
      continue
    }

    try {
      await sendEventRescheduledEmail({
        email: customer.email,
        name: customer.name ?? "",
        eventTitle,
        newDate,
        venueName,
        locale,
      })

      sent += 1
    } catch (error) {
      console.error(
        "Event date change email failed:",
        error,
      )
    }
  }

  return sent
}
