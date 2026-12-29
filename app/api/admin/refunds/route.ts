import {
    Types,
} from "mongoose"
import type {
    NextRequest,
} from "next/server"

import {
    auth,
} from "@/auth"
import {
    apiError,
    apiSuccess,
} from "@/lib/api/apiResponse"
import {
    dbConnect,
} from "@/lib/dbConnect"
import Event from "@/models/Event"
import Order from "@/models/Order"
import TicketRefund from "@/models/TicketRefund"
import User from "@/models/User"
import {
    REFUND_STATUSES,
} from "@/types/commerce"

export async function GET(
    request: NextRequest,
) {
    const session =
        await auth()

    if (!session?.user?.id) {
        return apiError(
            "authentication_required",
            401,
        )
    }

    if (
        session.user.role !==
        "admin"
    ) {
        return apiError(
            "access_denied",
            403,
        )
    }

    const requestedStatus =
        request.nextUrl.searchParams.get(
            "status",
        )

    let refundStatus:
        (typeof REFUND_STATUSES)[number] =
        "requested"

    if (requestedStatus) {
        const matchedStatus =
            REFUND_STATUSES.find(
                (status) =>
                    status ===
                    requestedStatus,
            )

        if (!matchedStatus) {
            return apiError(
                "invalid_refund_status",
                400,
            )
        }

        refundStatus =
            matchedStatus
    }

    await dbConnect()

    const refunds =
        await TicketRefund.find({
            status:
                refundStatus,
        })
            .sort({
                requestedAt: 1,
            })
            .lean()

    const customerIds =
        refunds.map(
            (refund) =>
                refund.customerId,
        )

    const eventIds =
        refunds.map(
            (refund) =>
                refund.eventId,
        )

    const orderIds =
        refunds.map(
            (refund) =>
                refund.orderId,
        )

    const [
        customers,
        events,
        orders,
    ] = await Promise.all([
        User.find({
            _id: {
                $in:
                    customerIds,
            },
        })
            .select(
                "name email",
            )
            .lean(),

        Event.find({
            _id: {
                $in:
                    eventIds,
            },
        })
            .select(
                "content startsAt timezone",
            )
            .lean(),

        Order.find({
            _id: {
                $in:
                    orderIds,
            },
        })
            .select(
                [
                    "orderNumber",
                    "subtotal",
                    "customerServiceFee",
                    "total",
                    "currency",
                ].join(" "),
            )
            .lean(),
    ])

    const customerMap =
        new Map(
            customers.map(
                (customer) => [
                    customer._id.toString(),
                    customer,
                ],
            ),
        )

    const eventMap =
        new Map(
            events.map(
                (event) => [
                    event._id.toString(),
                    event,
                ],
            ),
        )

    const orderMap =
        new Map(
            orders.map(
                (order) => [
                    order._id.toString(),
                    order,
                ],
            ),
        )

    return apiSuccess({
        refunds:
            refunds.map(
                (refund) => {
                    const customer =
                        customerMap.get(
                            refund.customerId.toString(),
                        )

                    const event =
                        eventMap.get(
                            refund.eventId.toString(),
                        )

                    const order =
                        orderMap.get(
                            refund.orderId.toString(),
                        )

                    const maximumServiceFeeRefund =
                        order &&
                            order.subtotal > 0
                            ? Math.round(
                                order.customerServiceFee *
                                (
                                    refund.ticketSubtotal /
                                    order.subtotal
                                ),
                            )
                            : 0

                    return {
                        id:
                            refund._id.toString(),

                        status:
                            refund.status,

                        customer: {
                            id:
                                refund.customerId.toString(),

                            name:
                                customer?.name ??
                                null,

                            email:
                                customer?.email ??
                                null,
                        },

                        event: event
                            ? {
                                id:
                                    event._id.toString(),

                                content:
                                    event.content,

                                startsAt:
                                    event.startsAt,

                                timezone:
                                    event.timezone,
                            }
                            : null,

                        order: order
                            ? {
                                id:
                                    order._id.toString(),

                                orderNumber:
                                    order.orderNumber,

                                subtotal:
                                    order.subtotal,

                                customerServiceFee:
                                    order.customerServiceFee,

                                total:
                                    order.total,

                                currency:
                                    order.currency,
                            }
                            : null,

                        ticketIds:
                            refund.ticketIds.map(
                                (ticketId) =>
                                    ticketId.toString(),
                            ),

                        ticketCount:
                            refund.ticketIds.length,

                        ticketSubtotal:
                            refund.ticketSubtotal,

                        taxAmount:
                            refund.taxAmount,

                        normalRefundAmount:
                            refund.ticketSubtotal +
                            refund.taxAmount,

                        maximumServiceFeeRefund,

                        includeServiceFee:
                            refund.includeServiceFee,

                        serviceFeeAmount:
                            refund.serviceFeeAmount,

                        amount:
                            refund.amount,

                        reason:
                            refund.reason,

                        reviewNote:
                            refund.reviewNote,

                        requestedAt:
                            refund.requestedAt,

                        reviewedAt:
                            refund.reviewedAt,

                        approvedAt:
                            refund.approvedAt,

                        rejectedAt:
                            refund.rejectedAt,
                    }
                },
            ),
    })
}