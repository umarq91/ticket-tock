// lib/commerce/requestTicketRefund.ts

import {
    randomUUID,
} from "crypto"
import mongoose, {
    Types,
} from "mongoose"

import {
    dbConnect,
} from "@/lib/dbConnect"
import {
    stripe,
} from "@/lib/stripe"
import Event from "@/models/Event"
import Order from "@/models/Order"
import Payment from "@/models/Payment"
import Ticket from "@/models/Ticket"
import TicketRefund from "@/models/TicketRefund"
import { syncNotifications } from "@/lib/notifications/sync"

interface RequestTicketRefundParams {
    orderId: string
    customerId: string
    ticketIds: string[]
    reason?: string
}

export class RefundError extends Error {
    code: string
    status: number

    constructor(
        code: string,
        status: number,
    ) {
        super(code)

        this.name =
            "RefundError"

        this.code = code
        this.status = status
    }
}

export async function requestTicketRefund({
    orderId,
    customerId,
    ticketIds,
    reason,
}: RequestTicketRefundParams) {
    if (
        !Types.ObjectId.isValid(
            orderId,
        ) ||
        !Types.ObjectId.isValid(
            customerId,
        ) ||
        ticketIds.some(
            (ticketId) =>
                !Types.ObjectId.isValid(
                    ticketId,
                ),
        )
    ) {
        throw new RefundError(
            "invalid_request",
            400,
        )
    }

    await dbConnect()

    const [
        order,
        payment,
        event,
    ] = await Promise.all([
        Order.findOne({
            _id: orderId,
            customerId,
        }),

        Payment.findOne({
            orderId,
            customerId,
        }),

        Order.findById(orderId)
            .select("eventId")
            .lean()
            .then((result) =>
                result
                    ? Event.findById(
                        result.eventId,
                    ).lean()
                    : null,
            ),
    ])

    if (!order || !payment) {
        throw new RefundError(
            "order_not_found",
            404,
        )
    }

    if (!event) {
        throw new RefundError(
            "event_not_found",
            404,
        )
    }

    if (
        ![
            "paid",
            "partially_refunded",
        ].includes(order.status)
    ) {
        throw new RefundError(
            "order_not_refundable",
            409,
        )
    }

    // Paid fully with TockCredit: no card payment, the refund goes back
    // as credit (the same reference its tickets carry).
    const stripePaymentIntentId =
        payment.stripePaymentIntentId ??
        (
            order.total > 0 &&
            (order.tockCreditApplied ?? 0) >= order.total
                ? `tockcredit_${order._id.toString()}`
                : null
        )

    if (!stripePaymentIntentId) {
        throw new RefundError(
            "payment_not_refundable",
            409,
        )
    }

    const cutoffHours =
        Number(
            process.env
                .REFUND_CUTOFF_HOURS ??
            48,
        )

    const refundCutoff =
        new Date(
            event.startsAt.getTime() -
            cutoffHours *
            60 *
            60 *
            1000,
        )

    if (
        new Date() >= refundCutoff
    ) {
        throw new RefundError(
            "refund_window_closed",
            409,
        )
    }

    const tickets =
        await Ticket.find({
            _id: {
                $in: ticketIds,
            },

            orderId:
                order._id,

            customerId:
                order.customerId,
        })

    if (
        tickets.length !==
        ticketIds.length
    ) {
        throw new RefundError(
            "ticket_not_found",
            404,
        )
    }

    if (
        tickets.some(
            (ticket) =>
                ticket.status !==
                "active",
        )
    ) {
        throw new RefundError(
            "ticket_not_refundable",
            409,
        )
    }

    let ticketSubtotal = 0
    let commissionRefund = 0

    const ticketCountByItem =
        new Map<number, number>()

    for (
        const ticket of tickets
    ) {
        ticketCountByItem.set(
            ticket.orderItemIndex,

            (
                ticketCountByItem.get(
                    ticket.orderItemIndex,
                ) ?? 0
            ) + 1,
        )
    }

    for (
        const [
            itemIndex,
            selectedQuantity,
        ] of ticketCountByItem
    ) {
        const item =
            order.items[
            itemIndex
            ]

        if (!item) {
            throw new RefundError(
                "order_item_not_found",
                409,
            )
        }

        ticketSubtotal +=
            item.unitPrice *
            selectedQuantity

        commissionRefund +=
            Math.round(
                item.platformCommission *
                (
                    selectedQuantity /
                    item.quantity
                ),
            )
    }

    const taxAmount =
        order.subtotal > 0
            ? Math.round(
                order.taxTotal *
                (
                    ticketSubtotal /
                    order.subtotal
                ),
            )
            : 0

    const refundAmount =
        ticketSubtotal +
        taxAmount

    const refundableOrderTotal =
        order.subtotal +
        order.taxTotal

    const remainingRefundable =
        Math.max(
            0,
            refundableOrderTotal -
            Math.min(
                order.refundedAmount,
                refundableOrderTotal,
            ),
        )

    if (
        refundAmount >
        remainingRefundable
    ) {
        throw new RefundError(
            "refund_amount_exceeded",
            409,
        )
    }

    const idempotencyKey =
        `refund-${order._id}-${randomUUID()}`

    const databaseSession =
        await mongoose.startSession()

    let refundRequestId:
        | string
        | undefined

    try {
        await databaseSession.withTransaction(
            async () => {
                const ticketUpdate =
                    await Ticket.updateMany(
                        {
                            _id: {
                                $in:
                                    tickets.map(
                                        (ticket) =>
                                            ticket._id,
                                    ),
                            },

                            status:
                                "active",
                        },

                        {
                            $set: {
                                status:
                                    "refund_requested",
                            },
                        },

                        {
                            session:
                                databaseSession,
                        },
                    )

                if (
                    ticketUpdate.modifiedCount !==
                    tickets.length
                ) {
                    throw new RefundError(
                        "ticket_refund_conflict",
                        409,
                    )
                }

                const refundRequest =
                    new TicketRefund({
                        orderId:
                            order._id,

                        paymentId:
                            payment._id,

                        customerId:
                            order.customerId,

                        promoterId:
                            order.promoterId,

                        eventId:
                            order.eventId,

                        includeServiceFee:
                            false,

                        serviceFeeAmount:
                            0,

                        ticketIds:
                            tickets.map(
                                (ticket) =>
                                    ticket._id,
                            ),

                        currency:
                            order.currency,

                        ticketSubtotal,

                        taxAmount,

                        amount:
                            refundAmount,

                        reviewedBy:
                            null,

                        reviewedAt:
                            null,

                        approvedAt:
                            null,

                        rejectedAt:
                            null,

                        reviewNote:
                            null,

                        commissionRefund,

                        status:
                            "requested",

                        reason:
                            reason?.trim() ||
                            null,

                        stripeRefundId:
                            null,

                        stripePaymentIntentId,

                        idempotencyKey,

                        failureReason:
                            null,

                        requiresRecovery:
                            false,

                        requestedAt:
                            new Date(),

                        completedAt:
                            null,

                        failedAt:
                            null,
                    })

                await refundRequest.save({
                    session:
                        databaseSession,
                })

                refundRequestId =
                    refundRequest._id.toString()
            },
        )
    } finally {
        await databaseSession.endSession()
    }

    if (!refundRequestId) {
        throw new RefundError(
            "refund_creation_failed",
            500,
        )
    }

    await syncNotifications("ticket_refund", refundRequestId)

    return {
        refundId:
            refundRequestId,

        status:
            "requested" as const,

        amount:
            refundAmount,

        currency:
            order.currency,

        requiresApproval:
            true,
    }
}