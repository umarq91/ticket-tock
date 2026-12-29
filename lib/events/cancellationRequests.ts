// lib/events/cancellationRequests.ts
//
// Promoters can't refund everyone on their own: when an event has sales, a
// promoter's cancellation becomes a request. Sales pause straight away, and
// nothing is refunded until a TicketTock admin approves it (which runs the
// normal cancelEvent) or rejects it (which puts the event back on sale).

import "server-only"

import {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  sendCancellationRequestEmail,
} from "@/lib/email"
import Event, {
  type EventStatus,
} from "@/models/Event"
import Order from "@/models/Order"
import Payment from "@/models/Payment"
import ResaleOrder from "@/models/ResaleOrder"
import User from "@/models/User"
import { PRIMARY_TICKETING_ENABLED } from "@/lib/features"
import { notifyUser, syncNotifications } from "@/lib/notifications/sync"

import {
  EventCancellationError,
} from "./cancelEvent"

// Statuses a promoter can ask to cancel from. Drafts and events without
// sales are cancelled directly instead.
const REQUESTABLE_STATUSES: EventStatus[] = [
  "pending_review",
  "published",
  "paused",
]

export interface CancellationPreview {
  // Paid orders that would be refunded.
  ordersToRefund: number
  // Fans holding tickets bought on resale.
  resaleOrdersToRefund: number
  // The most that would go back to buyers, per currency (minor units).
  totals: {
    currency: string
    amount: number
  }[]
}

/**
 * How much a cancellation would refund, so whoever cancels sees the total
 * first. Amounts are "up to": they include everything still refundable on
 * each payment.
 */
export async function getCancellationPreview(
  eventId: string,
): Promise<CancellationPreview> {
  await dbConnect()

  const orders =
    await Order.find({
      eventId,
      status: {
        $in: [
          "paid",
          "partially_refunded",
        ],
      },
    })
      .select("_id")
      .lean()

  const payments =
    orders.length > 0
      ? await Payment.find({
        orderId: {
          $in: orders.map(
            (order) => order._id,
          ),
        },
      })
        .select("currency amountCaptured amountRefunded")
        .lean()
      : []

  const resaleOrders =
    await ResaleOrder.find({
      eventId,
      status: {
        $in: [
          "paid",
          "partially_refunded",
        ],
      },
    })
      .select("currency total refundedAmount")
      .lean()

  const totals =
    new Map<string, number>()

  for (const payment of payments) {
    totals.set(
      payment.currency,
      (totals.get(payment.currency) ?? 0) +
      Math.max(
        0,
        payment.amountCaptured -
        payment.amountRefunded,
      ),
    )
  }

  for (const order of resaleOrders) {
    totals.set(
      order.currency,
      (totals.get(order.currency) ?? 0) +
      Math.max(
        0,
        order.total -
        (order.refundedAmount ?? 0),
      ),
    )
  }

  return {
    ordersToRefund:
      orders.length,
    resaleOrdersToRefund:
      resaleOrders.length,
    totals: [
      ...totals.entries(),
    ].map(
      ([currency, amount]) => ({
        currency,
        amount,
      }),
    ),
  }
}

export async function eventHasPaidSales(
  eventId: string,
) {
  const preview =
    await getCancellationPreview(
      eventId,
    )

  return (
    preview.ordersToRefund > 0 ||
    preview.resaleOrdersToRefund > 0
  )
}

/**
 * Records a promoter's cancellation request and pauses sales. Admins are
 * emailed. Asking again while a request is open just keeps the first one.
 */
export async function requestEventCancellation({
  eventId,
  requestedBy,
  reason,
}: {
  eventId: string
  requestedBy: string
  reason: string
}) {
  if (
    !Types.ObjectId.isValid(eventId) ||
    !Types.ObjectId.isValid(requestedBy)
  ) {
    throw new EventCancellationError(
      "invalid_request",
      400,
    )
  }

  await dbConnect()

  const event =
    await Event.findById(eventId)

  if (!event) {
    throw new EventCancellationError(
      "event_not_found",
      404,
    )
  }

  if (event.cancellationRequestedAt) {
    return {
      status: "cancellation_requested" as const,
      requestedAt:
        event.cancellationRequestedAt.toISOString(),
    }
  }

  if (
    !REQUESTABLE_STATUSES.includes(
      event.status,
    )
  ) {
    throw new EventCancellationError(
      "event_not_cancellable",
      409,
    )
  }

  const now = new Date()

  const update =
    await Event.updateOne(
      {
        _id: event._id,
        status: event.status,
        cancellationRequestedAt: null,
      },
      {
        $set: {
          // "paused" stops new checkouts and reservations.
          status: "paused",
          statusBeforeCancellationRequest:
            event.status,
          cancellationRequestedAt: now,
          cancellationRequestedBy:
            new Types.ObjectId(
              requestedBy,
            ),
          cancellationRequestReason:
            reason,
        },
      },
    )

  if (update.modifiedCount !== 1) {
    throw new EventCancellationError(
      "event_cancellation_conflict",
      409,
    )
  }

  await syncNotifications("event", event._id)
  await notifyAdmins({
    eventId,
    eventTitle:
      eventTitleOf(event),
    reason,
  })

  return {
    status: "cancellation_requested" as const,
    requestedAt:
      now.toISOString(),
  }
}

/**
 * Turns a cancellation request down and puts the event back the way it was.
 */
export async function rejectEventCancellationRequest(
  eventId: string,
) {
  if (!Types.ObjectId.isValid(eventId)) {
    throw new EventCancellationError(
      "invalid_request",
      400,
    )
  }

  await dbConnect()

  const event =
    await Event.findById(eventId)
      .select(
        "status statusBeforeCancellationRequest cancellationRequestedAt cancellationRequestedBy content sourceLocale",
      )
      .lean()

  if (!event) {
    throw new EventCancellationError(
      "event_not_found",
      404,
    )
  }

  if (!event.cancellationRequestedAt) {
    throw new EventCancellationError(
      "no_cancellation_request",
      409,
    )
  }

  await Event.updateOne(
    {
      _id: event._id,
      cancellationRequestedAt: {
        $ne: null,
      },
    },
    {
      $set: {
        status:
          event.statusBeforeCancellationRequest ??
          "published",
        statusBeforeCancellationRequest:
          null,
        cancellationRequestedAt: null,
        cancellationRequestedBy: null,
        cancellationRequestReason: null,
      },
    },
  )

  await syncNotifications("event", event._id)
  // The request is wiped above, so this can't be read back from the event.
  await notifyUser(event.cancellationRequestedBy, {
    name: `event:${eventId}:cancellation:${event.cancellationRequestedAt.getTime()}`,
    type: "eventCancellationDeclined",
    href: PRIMARY_TICKETING_ENABLED ? `/dashboard/events/${eventId}/edit` : "/dashboard/finance",
    params: { event: eventTitleOf(event) },
  })

  return {
    status: "request_rejected" as const,
  }
}

export async function countOpenCancellationRequests() {
  await dbConnect()

  return Event.countDocuments({
    cancellationRequestedAt: {
      $ne: null,
    },
    status: {
      $ne: "cancelled",
    },
  })
}

function eventTitleOf(event: {
  sourceLocale?: string
  content?: {
    en?: { title?: string } | null
    es?: { title?: string } | null
    pt?: { title?: string } | null
  } | null
}) {
  const content =
    event.sourceLocale === "en"
      ? event.content?.en
      : event.sourceLocale === "pt-BR"
        ? event.content?.pt
        : event.content?.es

  return (
    content?.title ??
    event.content?.en?.title ??
    event.content?.es?.title ??
    "Ticket-Tock event"
  )
}

async function notifyAdmins({
  eventId,
  eventTitle,
  reason,
}: {
  eventId: string
  eventTitle: string
  reason: string
}) {
  const admins =
    await User.find({
      role: "admin",
      accountStatus: "active",
    })
      .select("email name")
      .lean()

  for (const admin of admins) {
    if (!admin.email) {
      continue
    }

    try {
      await sendCancellationRequestEmail({
        email: admin.email,
        name: admin.name ?? "",
        eventId,
        eventTitle,
        reason,
      })
    } catch (error) {
      console.error(
        "Cancellation request email failed:",
        error,
      )
    }
  }
}
