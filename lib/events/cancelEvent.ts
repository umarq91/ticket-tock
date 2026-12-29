// lib/events/cancelEvent.ts

import "server-only"

import mongoose, {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  sendEventCancelledEmail,
  type EmailLocale,
} from "@/lib/email"
import {
  stripe,
} from "@/lib/stripe"
import Event, {
  type EventStatus,
} from "@/models/Event"
import { findExistingStripeRefund } from "@/lib/commerce/approvedRefund"
import { reconcileStripeRefund } from "@/lib/commerce/reconcileStripeRefund"
import Order from "@/models/Order"
import Payment from "@/models/Payment"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import ResaleListing from "@/models/ResaleListing"
import ResaleOrder from "@/models/ResaleOrder"
import ResellerPayout from "@/models/ResellerPayout"
import Ticket from "@/models/Ticket"
import TicketRefund from "@/models/TicketRefund"
import {
  creditOnlyRefund,
  splitRefund,
} from "@/lib/pricing/tockCreditSpending"
import TicketTier from "@/models/TicketTier"
import User from "@/models/User"
import { syncNotifications } from "@/lib/notifications/sync"
import type {
  OrderStatus,
  RefundStatus,
} from "@/types/commerce"

export class EventCancellationError extends Error {
  constructor(
    public code: string,
    public status: number,
  ) {
    super(code)
  }
}

export interface EventCancellationSummary {
  eventId: string
  status: "cancelled"
  ordersToRefund: number
  refundsStarted: number
  refundsAlreadyDone: number
  refundsFailed: number
  failedOrderIds: string[]
  // Short, distinct reasons for failed refunds, shown to the admin.
  failureReasons: string[]
  // Fans who bought a ticket on resale are refunded what they paid for the
  // resale, and the seller's pending payout is cancelled.
  resaleRefundsStarted: number
  // Resale purchases that could not be reversed automatically, usually
  // because the seller's payout was already sent. Shown to the admin.
  resaleTicketsNeedingManualRefund: number
  emailsSent: number
}

const CANCELLABLE_STATUSES: EventStatus[] = [
  "draft",
  "pending_review",
  "rejected",
  "published",
  "paused",
  "cancelled", // running it again retries refunds that did not go through
]

const OPEN_CHECKOUT_STATUSES: OrderStatus[] = [
  "pending",
  "checkout_created",
  "processing",
]

const REFUNDABLE_ORDER_STATUSES: OrderStatus[] = [
  "paid",
  "partially_refunded",
]

// Refunds that are already on their way or done; never sent twice.
const SETTLED_REFUND_STATUSES: RefundStatus[] = [
  "processing",
  "pending",
  "requires_action",
  "succeeded",
]

function cancellationRefundKey(
  orderId: string,
) {
  return `event-cancellation-${orderId}`
}

function eventEmailLocale(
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
 * Cancels an event and refunds every buyer in full (ticket price, tax and
 * service fee). Safe to call again: it only retries refunds that have not
 * gone through, and emails buyers only the first time.
 *
 * Refunds use the same TicketRefund records and Stripe metadata as an
 * approved refund request, so the Stripe webhook updates tickets, orders and
 * the promoter's balance exactly as it does for any other refund.
 */
export async function cancelEvent({
  eventId,
  cancelledBy,
  reason,
}: {
  eventId: string
  cancelledBy: string
  reason: string
}): Promise<EventCancellationSummary> {
  if (
    !Types.ObjectId.isValid(eventId) ||
    !Types.ObjectId.isValid(cancelledBy)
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

  if (
    !CANCELLABLE_STATUSES.includes(
      event.status,
    )
  ) {
    throw new EventCancellationError(
      "event_not_cancellable",
      409,
    )
  }

  const firstCancellation =
    event.status !== "cancelled"

  // Everyone holding a ticket, including fans who bought on resale, collected
  // before refunds change any ticket status.
  const ticketHolderIds =
    firstCancellation
      ? await Ticket.distinct(
        "customerId",
        {
          eventId: event._id,
          status: {
            $in: [
              "active",
              "listed_for_resale",
              "refund_requested",
              "refund_pending",
            ],
          },
        },
      )
      : []

  if (firstCancellation) {
    await markEventCancelled({
      eventId: event._id,
      cancelledBy,
      reason,
    })

    // Before the refunds, which take a while and change the tickets.
    await syncNotifications("event", event._id)

    await expireOpenCheckouts(
      event._id,
    )
  }

  // Resale purchases first: refunding them gives each original seller's
  // ticket back to them, so the original-order refunds below include it.
  const resale =
    await reverseAllResaleOrders({
      eventId: event._id,
    })

  const summary =
    await refundAllOrders({
      eventId: event._id,
      cancelledBy,
    })

  summary.resaleRefundsStarted =
    resale.refundsStarted

  summary.resaleTicketsNeedingManualRefund =
    resale.needsManualRefund

  if (firstCancellation) {
    const sourceContent =
      event.sourceLocale === "en"
        ? event.content?.en
        : event.sourceLocale === "pt-BR"
          ? event.content?.pt
          : event.content?.es

    summary.emailsSent =
      await emailTicketHolders({
        customerIds:
          ticketHolderIds,
        eventTitle:
          sourceContent?.title ??
          "Ticket-Tock",
        locale:
          eventEmailLocale(
            event.sourceLocale,
          ),
        reason,
      })
  }

  return summary
}

async function markEventCancelled({
  eventId,
  cancelledBy,
  reason,
}: {
  eventId: Types.ObjectId
  cancelledBy: string
  reason: string
}) {
  const databaseSession =
    await mongoose.startSession()

  try {
    await databaseSession.withTransaction(
      async () => {
        const now = new Date()

        const update =
          await Event.updateOne(
            {
              _id: eventId,
              status: {
                $in: CANCELLABLE_STATUSES.filter(
                  (status) =>
                    status !== "cancelled",
                ),
              },
            },
            {
              $set: {
                status: "cancelled",
                cancelledAt: now,
                cancelledBy:
                  new Types.ObjectId(
                    cancelledBy,
                  ),
                cancellationReason:
                  reason,
                cancellationRequestedAt:
                  null,
                cancellationRequestedBy:
                  null,
                cancellationRequestReason:
                  null,
                statusBeforeCancellationRequest:
                  null,
              },
            },
            {
              session: databaseSession,
            },
          )

        if (update.modifiedCount !== 1) {
          throw new EventCancellationError(
            "event_cancellation_conflict",
            409,
          )
        }

        // Stop sales and price drops.
        await TicketTier.updateMany(
          {
            eventId,
          },
          {
            $set: {
              status: "ended",
            },
          },
          {
            session: databaseSession,
          },
        )

        await PriceDropSchedule.updateMany(
          {
            eventId,
            status: {
              $in: [
                "draft",
                "scheduled",
                "active",
                "paused",
              ],
            },
          },
          {
            $set: {
              status: "cancelled",
            },
          },
          {
            session: databaseSession,
          },
        )

        // Close resale listings that nobody is buying right now, and give
        // those tickets back to their owners so they are refunded below.
        const listings =
          await ResaleListing.find({
            eventId,
            status: "active",
          })
            .select("_id ticketId")
            .session(databaseSession)
            .lean()

        if (listings.length > 0) {
          await ResaleListing.updateMany(
            {
              _id: {
                $in: listings.map(
                  (listing) =>
                    listing._id,
                ),
              },
              status: "active",
            },
            {
              $set: {
                status: "cancelled",
              },
            },
            {
              session: databaseSession,
            },
          )

          await Ticket.updateMany(
            {
              _id: {
                $in: listings.map(
                  (listing) =>
                    listing.ticketId,
                ),
              },
              status:
                "listed_for_resale",
            },
            {
              $set: {
                status: "active",
              },
            },
            {
              session: databaseSession,
            },
          )
        }
      },
    )
  } finally {
    await databaseSession.endSession()
  }
}

// Ends checkouts that are still open so nobody can pay for a cancelled
// event. Stripe then sends checkout.session.expired, and the webhook releases
// the reserved tickets as usual. A payment that still slips through is
// refunded the next time cancellation runs.
async function expireOpenCheckouts(
  eventId: Types.ObjectId,
) {
  const openOrders =
    await Order.find({
      eventId,
      status: {
        $in: OPEN_CHECKOUT_STATUSES,
      },
      stripeCheckoutSessionId: {
        $type: "string",
      },
    })
      .select("stripeCheckoutSessionId")
      .lean()

  for (const order of openOrders) {
    try {
      await stripe.checkout.sessions.expire(
        order.stripeCheckoutSessionId as string,
      )
    } catch (error) {
      // Already completed or expired: nothing to do.
      console.warn(
        "Could not expire checkout for cancelled event:",
        error instanceof Error
          ? error.message
          : error,
      )
    }
  }
}

async function refundAllOrders({
  eventId,
  cancelledBy,
}: {
  eventId: Types.ObjectId
  cancelledBy: string
}): Promise<EventCancellationSummary> {
  const summary: EventCancellationSummary = {
    eventId: eventId.toString(),
    status: "cancelled",
    ordersToRefund: 0,
    refundsStarted: 0,
    refundsAlreadyDone: 0,
    refundsFailed: 0,
    failedOrderIds: [],
    failureReasons: [],
    resaleRefundsStarted: 0,
    resaleTicketsNeedingManualRefund: 0,
    emailsSent: 0,
  }

  const orders =
    await Order.find({
      eventId,
      status: {
        $in: REFUNDABLE_ORDER_STATUSES,
      },
    })
      .select("_id")
      .lean()

  summary.ordersToRefund =
    orders.length

  for (const order of orders) {
    const orderId =
      order._id.toString()

    try {
      const result =
        await refundOrder({
          orderId,
          cancelledBy,
        })

      if (result === "started") {
        summary.refundsStarted += 1
      } else {
        summary.refundsAlreadyDone += 1
      }
    } catch (error) {
      console.error(
        "Event cancellation refund failed:",
        orderId,
        error,
      )

      summary.refundsFailed += 1
      summary.failedOrderIds.push(orderId)

      const reasonText =
        (
          error instanceof Error
            ? error.message
            : String(error)
        ).slice(0, 200)

      if (
        !summary.failureReasons.includes(
          reasonText,
        )
      ) {
        summary.failureReasons.push(
          reasonText,
        )
      }
    }
  }

  return summary
}

async function refundOrder({
  orderId,
  cancelledBy,
}: {
  orderId: string
  cancelledBy: string
}): Promise<"started" | "nothing_to_refund"> {
  const idempotencyKey =
    cancellationRefundKey(orderId)

  let refund =
    await TicketRefund.findOne({
      idempotencyKey,
    })

  if (
    refund &&
    SETTLED_REFUND_STATUSES.includes(
      refund.status,
    )
  ) {
    return "nothing_to_refund"
  }

  // Stripe idempotency key for this attempt. It changes only after a
  // recorded failure, so retrying a failed refund really sends it again,
  // while retrying after a crash replays the original request and Stripe
  // returns the same refund instead of paying the buyer twice.
  let attemptKey = 0

  if (!refund) {
    const created =
      await createCancellationRefund({
        orderId,
        cancelledBy,
        idempotencyKey,
      })

    if (!created) {
      return "nothing_to_refund"
    }

    refund = created
  } else {
    attemptKey =
      refund.failedAt?.getTime() ?? 0

    // An earlier attempt failed or was interrupted: hold its tickets again
    // and retry.
    await Ticket.updateMany(
      {
        _id: {
          $in: refund.ticketIds,
        },
        status: {
          $in: [
            "active",
            "refund_requested",
          ],
        },
      },
      {
        $set: {
          status: "refund_pending",
        },
      },
    )

    refund.status = "approved"
    refund.failureReason = null
    refund.failedAt = null
    await refund.save()
  }

  if (
    refund.amount -
    (refund.creditAmount ?? 0) <=
    0
  ) {
    // All TockCredit: nothing for the card, settled now.
    await reconcileStripeRefund(
      creditOnlyRefund(
        refund._id.toString(),
      ),
    )

    return "started"
  }

  try {
    // A retry after a failure or an interruption: Stripe may already have
    // accepted the earlier attempt even though our record says otherwise
    // (for example, the database write after Stripe failed). Look first so
    // the buyer is never refunded twice.
    if (attemptKey !== 0 || refund.stripeRefundId) {
      const existing =
        await findExistingStripeRefund({
          paymentIntentId:
            refund.stripePaymentIntentId,
          metadataKey:
            "refundRequestId",
          metadataValue:
            refund._id.toString(),
        })

      if (existing) {
        await TicketRefund.updateOne(
          {
            _id: refund._id,
          },
          {
            $set: {
              stripeRefundId:
                existing.id,
              status:
                existing.status ===
                  "succeeded"
                  ? "processing"
                  : existing.status ?? "processing",
              failureReason: null,
              failedAt: null,
            },
          },
        )

        return "started"
      }
    }

    const stripeRefund =
      await stripe.refunds.create(
        {
          payment_intent:
            refund.stripePaymentIntentId,
          amount:
            refund.amount -
            (refund.creditAmount ?? 0),
          reason:
            "requested_by_customer",
          metadata: {
            refundRequestId:
              refund._id.toString(),
            eventCancellation: "true",
            reviewedBy: cancelledBy,
          },
        },
        {
          idempotencyKey:
            `${idempotencyKey}-${attemptKey}`,
        },
      )

    await TicketRefund.updateOne(
      {
        _id: refund._id,
        status: {
          $in: [
            "approved",
            "processing",
            "pending",
          ],
        },
      },
      {
        $set: {
          stripeRefundId:
            stripeRefund.id,
          status:
            stripeRefund.status ===
              "succeeded"
              ? "processing"
              : stripeRefund.status,
        },
      },
    )

    return "started"
  } catch (error) {
    await TicketRefund.updateOne(
      {
        _id: refund._id,
        status: "approved",
      },
      {
        $set: {
          status: "failed",
          failureReason:
            error instanceof Error
              ? error.message
              : "Stripe refund failed",
          failedAt: new Date(),
        },
      },
    )
    await syncNotifications("ticket_refund", refund._id)

    throw error
  }
}

async function createCancellationRefund({
  orderId,
  cancelledBy,
  idempotencyKey,
}: {
  orderId: string
  cancelledBy: string
  idempotencyKey: string
}) {
  const databaseSession =
    await mongoose.startSession()

  try {
    let createdRefundId:
      | Types.ObjectId
      | null = null
    let replacedIds: Types.ObjectId[] = []

    await databaseSession.withTransaction(
      async () => {
        createdRefundId = null

        // One at a time: the first operation of a MongoDB transaction starts
        // it, so two in parallel both try to start it and the server
        // rejects the second ("can start a new transaction at the active
        // transaction number").
        const order =
          await Order.findById(orderId)
            .session(databaseSession)

        const payment =
          await Payment.findOne({
            orderId,
          }).session(databaseSession)

        if (!order || !payment) {
          throw new Error(
            "refund_records_incomplete",
          )
        }

        // Paid fully with TockCredit: no card payment, it all goes back as
        // credit (the same reference its tickets carry).
        const paymentReference =
          payment.stripePaymentIntentId ??
          (
            order.total > 0 &&
            (order.tockCreditApplied ?? 0) >= order.total
              ? `tockcredit_${order._id.toString()}`
              : null
          )

        if (!paymentReference) {
          throw new Error(
            "payment_not_refundable",
          )
        }

        // Replace refund requests the buyer already made for this order: the
        // cancellation refund covers all their tickets, fee included.
        const openRequests =
          await TicketRefund.find({
            orderId: order._id,
            status: {
              $in: [
                "requested",
                "failed",
              ],
            },
          }).session(databaseSession)

        replacedIds = openRequests.map((request) => request._id)

        for (const request of openRequests) {
          request.status = "cancelled"
          request.reviewNote =
            "Replaced by the event cancellation refund."
          request.reviewedAt = new Date()
          await request.save({
            session: databaseSession,
          })
        }

        if (openRequests.length > 0) {
          await Ticket.updateMany(
            {
              _id: {
                $in: openRequests.flatMap(
                  (request) =>
                    request.ticketIds,
                ),
              },
              status: {
                $in: [
                  "refund_requested",
                  "refund_pending",
                ],
              },
            },
            {
              $set: {
                status: "active",
              },
            },
            {
              session: databaseSession,
            },
          )
        }

        // Only tickets the original buyer still holds. A ticket resold to
        // another fan keeps this orderId but was paid for by that fan, so it
        // is refunded by hand (see resaleTicketsNeedingManualRefund).
        const tickets =
          await Ticket.find({
            orderId: order._id,
            customerId:
              order.customerId,
            resaleGeneration: 0,
            status: {
              $in: [
                "active",
                "listed_for_resale",
              ],
            },
          }).session(databaseSession)

        if (tickets.length === 0) {
          return
        }

        let ticketSubtotal = 0
        let commissionRefund = 0

        const countByItem =
          new Map<number, number>()

        for (const ticket of tickets) {
          countByItem.set(
            ticket.orderItemIndex,
            (
              countByItem.get(
                ticket.orderItemIndex,
              ) ?? 0
            ) + 1,
          )
        }

        for (
          const [
            itemIndex,
            quantity,
          ] of countByItem
        ) {
          const item =
            order.items[itemIndex]

          if (!item) {
            throw new Error(
              "order_item_not_found",
            )
          }

          ticketSubtotal +=
            item.unitPrice * quantity

          commissionRefund +=
            Math.round(
              item.platformCommission *
              (quantity / item.quantity),
            )
        }

        const share =
          order.subtotal > 0
            ? ticketSubtotal /
              order.subtotal
            : 0

        const taxAmount =
          Math.round(
            order.taxTotal * share,
          )

        const serviceFeeAmount =
          Math.round(
            order.customerServiceFee *
            share,
          )

        const remainingCaptured =
          payment.amountCaptured -
          payment.amountRefunded

        const refundId =
          new Types.ObjectId()

        // Paid partly with TockCredit: that part goes back as credit.
        const split =
          await splitRefund({
            order,
            refundId,
            amount:
              ticketSubtotal +
              taxAmount +
              serviceFeeAmount,
            session: databaseSession,
          })

        const creditAmount =
          Math.min(
            split.creditAmount,
            split.creditLeft,
          )

        // Never refund more than is left on the payment.
        const amount =
          Math.min(
            split.cardAmount,
            Math.max(0, remainingCaptured),
          ) +
          creditAmount

        if (amount <= 0) {
          return
        }

        const ticketUpdate =
          await Ticket.updateMany(
            {
              _id: {
                $in: tickets.map(
                  (ticket) =>
                    ticket._id,
                ),
              },
              status: {
                $in: [
                  "active",
                  "listed_for_resale",
                ],
              },
            },
            {
              $set: {
                status:
                  "refund_pending",
              },
            },
            {
              session: databaseSession,
            },
          )

        if (
          ticketUpdate.modifiedCount !==
          tickets.length
        ) {
          throw new Error(
            "ticket_refund_conflict",
          )
        }

        const now = new Date()

        const refund =
          new TicketRefund({
            _id: refundId,
            orderId: order._id,
            paymentId: payment._id,
            customerId:
              order.customerId,
            promoterId:
              order.promoterId,
            eventId: order.eventId,
            includeServiceFee: true,
            serviceFeeAmount,
            ticketIds: tickets.map(
              (ticket) => ticket._id,
            ),
            currency: order.currency,
            ticketSubtotal,
            taxAmount,
            amount,
            creditAmount,
            commissionRefund,
            status: "approved",
            reason: "Event cancelled",
            reviewedBy:
              new Types.ObjectId(
                cancelledBy,
              ),
            reviewedAt: now,
            approvedAt: now,
            rejectedAt: null,
            reviewNote:
              "Automatic full refund: event cancelled.",
            stripeRefundId: null,
            stripePaymentIntentId:
              paymentReference,
            idempotencyKey,
            failureReason: null,
            requiresRecovery: false,
            requestedAt: now,
            completedAt: null,
            failedAt: null,
          })

        await refund.save({
          session: databaseSession,
        })

        createdRefundId = refund._id
      },
    )

    for (const replacedId of replacedIds) {
      await syncNotifications("ticket_refund", replacedId)
    }

    return createdRefundId
      ? TicketRefund.findById(
        createdRefundId,
      )
      : null
  } finally {
    await databaseSession.endSession()
  }
}

async function emailTicketHolders({
  customerIds,
  eventTitle,
  locale,
  reason,
}: {
  customerIds: Types.ObjectId[]
  eventTitle: string
  locale: EmailLocale
  reason: string
}) {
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

  let sent = 0

  for (const customer of customers) {
    if (!customer.email) {
      continue
    }

    try {
      await sendEventCancelledEmail({
        email: customer.email,
        name: customer.name ?? "",
        eventTitle,
        reason,
        locale,
      })

      sent += 1
    } catch (error) {
      console.error(
        "Event cancellation email failed:",
        error,
      )
    }
  }

  return sent
}

const REVERSIBLE_RESALE_ORDER_STATUSES = [
  "paid",
  "partially_refunded",
] as const

// Payouts we can still stop. Anything else means the seller was already
// paid (or is being paid), so the case is handled by hand.
const CANCELLABLE_PAYOUT_STATUSES = [
  "pending",
  "eligible",
  "failed",
] as const

async function reverseAllResaleOrders({
  eventId,
}: {
  eventId: Types.ObjectId
}) {
  const result = {
    refundsStarted: 0,
    needsManualRefund: 0,
  }

  const resaleOrders =
    await ResaleOrder.find({
      eventId,
      status: {
        $in: REVERSIBLE_RESALE_ORDER_STATUSES,
      },
    })
      .select("_id")
      .lean()

  for (const resaleOrder of resaleOrders) {
    try {
      const outcome =
        await reverseResaleOrder(
          resaleOrder._id.toString(),
        )

      if (outcome === "refunded") {
        result.refundsStarted += 1
      } else if (
        outcome === "needs_manual"
      ) {
        result.needsManualRefund += 1
      }
    } catch (error) {
      console.error(
        "Resale refund for cancelled event failed:",
        resaleOrder._id.toString(),
        error,
      )

      result.needsManualRefund += 1
    }
  }

  return result
}

/**
 * Reverses one resale purchase for a cancelled event:
 *   1. stops the seller's payout if it hasn't been sent,
 *   2. refunds the buyer what they paid for the resale (once, even if run
 *      again),
 *   3. gives the seller's original ticket back to them so the normal
 *      original-order refund returns what they first paid.
 * If the seller was already paid, the buyer is still refunded but the case
 * is flagged for an admin instead of refunding the seller as well.
 */
export async function reverseResaleOrder(
  resaleOrderId: string,
): Promise<"refunded" | "nothing_to_refund" | "needs_manual"> {
  const order =
    await ResaleOrder.findById(
      resaleOrderId,
    )

  if (
    !order ||
    !REVERSIBLE_RESALE_ORDER_STATUSES.includes(
      order.status as (typeof REVERSIBLE_RESALE_ORDER_STATUSES)[number],
    ) ||
    !order.stripePaymentIntentId
  ) {
    return "nothing_to_refund"
  }

  const amount =
    order.total -
    (order.refundedAmount ?? 0)

  if (amount <= 0) {
    return "nothing_to_refund"
  }

  await ResellerPayout.updateMany(
    {
      resaleOrderId:
        order._id,
      status: {
        $in: CANCELLABLE_PAYOUT_STATUSES,
      },
    },
    {
      $set: {
        status: "cancelled",
      },
    },
  )

  const payoutAlreadySent =
    (await ResellerPayout.countDocuments({
      resaleOrderId:
        order._id,
      status: {
        $nin: [
          "cancelled",
        ],
      },
    })) > 0

  const existing =
    await findExistingStripeRefund({
      paymentIntentId:
        order.stripePaymentIntentId,
      metadataKey:
        "resaleOrderId",
      metadataValue:
        order._id.toString(),
    })

  if (!existing) {
    await stripe.refunds.create(
      {
        payment_intent:
          order.stripePaymentIntentId,
        amount,
        reason:
          "requested_by_customer",
        metadata: {
          refundType:
            "event_cancellation_resale",
          resaleOrderId:
            order._id.toString(),
        },
      },
      {
        idempotencyKey:
          `event-cancellation-resale-${order._id.toString()}`,
      },
    )
  }

  const now = new Date()

  await ResaleOrder.updateOne(
    {
      _id: order._id,
      status: {
        $in: REVERSIBLE_RESALE_ORDER_STATUSES,
      },
    },
    {
      $set: {
        status: "refunded",
        refundedAmount:
          order.total,
        refundedAt: now,
      },
    },
  )

  await syncNotifications("resale_sale", order._id)

  if (order.replacementTicketId) {
    await Ticket.updateOne(
      {
        _id:
          order.replacementTicketId,
        status: {
          $in: [
            "active",
            "listed_for_resale",
          ],
        },
      },
      {
        $set: {
          status: "refunded",
          refundedAt: now,
        },
      },
    )
  }

  if (payoutAlreadySent) {
    return "needs_manual"
  }

  // The seller's ticket: an original purchase becomes refundable again
  // (refunded with the original order below); a ticket the seller had
  // bought on resale is simply closed, because that purchase is reversed
  // on its own.
  const sourceTicket =
    await Ticket.findById(
      order.sourceTicketId,
    )
      .select("resaleGeneration status")
      .lean()

  if (
    sourceTicket &&
    sourceTicket.status === "resold"
  ) {
    await Ticket.updateOne(
      {
        _id: sourceTicket._id,
        status: "resold",
      },
      {
        $set: {
          status:
            sourceTicket.resaleGeneration ===
              0
              ? "active"
              : "cancelled",
        },
      },
    )
  }

  return "refunded"
}

/**
 * A payment that lands after its event was cancelled (the buyer paid at the
 * same moment the event was cancelled). Refunds it in full straight away,
 * using the same cancellation refund as everyone else.
 */
export async function refundLatePaymentForCancelledEvent({
  orderId,
  resaleOrderId,
}: {
  orderId?: string | null
  resaleOrderId?: string | null
}) {
  await dbConnect()

  if (
    resaleOrderId &&
    Types.ObjectId.isValid(resaleOrderId)
  ) {
    const resaleOrder =
      await ResaleOrder.findById(
        resaleOrderId,
      )
        .select("eventId")
        .lean()

    const event =
      resaleOrder
        ? await Event.findById(
          resaleOrder.eventId,
        )
          .select("status")
          .lean()
        : null

    if (event?.status === "cancelled") {
      await reverseResaleOrder(
        resaleOrderId,
      )
    }

    return
  }

  if (
    !orderId ||
    !Types.ObjectId.isValid(orderId)
  ) {
    return
  }

  const order =
    await Order.findById(orderId)
      .select("eventId status")
      .lean()

  if (
    !order ||
    !REFUNDABLE_ORDER_STATUSES.includes(
      order.status,
    )
  ) {
    return
  }

  const event =
    await Event.findById(
      order.eventId,
    )
      .select("status cancelledBy promoterId")
      .lean()

  if (event?.status !== "cancelled") {
    return
  }

  await refundOrder({
    orderId,
    cancelledBy:
      (
        event.cancelledBy ??
        event.promoterId
      ).toString(),
  })
}
