import {
    Types,
} from "mongoose"

import {
    reconcileResellerPayoutRefund,
} from "@/lib/commerce/reconcileResellerPayoutRefund"
import {
    dbConnect,
} from "@/lib/dbConnect"
import {
    stripe,
} from "@/lib/stripe"
import {
    findRefundForResellerPayout,
} from "@/lib/commerce/resellerPayoutRetry"
import ResaleOrder from "@/models/ResaleOrder"
import ResellerPayout from "@/models/ResellerPayout"
import Ticket from "@/models/Ticket"
import { syncNotifications } from "@/lib/notifications/sync"

export async function processResellerPayout(
    payoutId: string,
) {
    if (
        !Types.ObjectId.isValid(
            payoutId,
        )
    ) {
        throw new Error(
            "invalid_reseller_payout_id",
        )
    }

    await dbConnect()

    let payout =
        await ResellerPayout.findById(
            payoutId,
        )

    if (!payout) {
        throw new Error(
            "reseller_payout_not_found",
        )
    }

    if (
        payout.status ===
        "succeeded"
    ) {
        return {
            payoutId:
                payout._id.toString(),

            status:
                payout.status,

            stripeRefundId:
                payout.stripeRefundId,

            duplicate:
                true,
        }
    }

    if (
        payout.eligibleAt >
        new Date()
    ) {
        throw new Error(
            "reseller_payout_not_yet_eligible",
        )
    }

    const [
        resaleOrder,
        replacementTicket,
    ] = await Promise.all([
        ResaleOrder.findById(
            payout.resaleOrderId,
        )
            .select(
                "status refundedAmount disputedAmount",
            )
            .lean(),

        Ticket.findById(
            payout.replacementTicketId,
        )
            .select(
                "status customerId",
            )
            .lean(),
    ])

    if (
        !resaleOrder ||
        resaleOrder.status !==
        "paid" ||
        resaleOrder.refundedAmount >
        0 ||
        resaleOrder.disputedAmount >
        0
    ) {
        throw new Error(
            "reseller_payout_order_not_eligible",
        )
    }

    if (
        !replacementTicket ||
        replacementTicket
            .customerId.toString() !==
        payout.buyerId.toString() ||
        [
            "refund_requested",
            "refund_pending",
            "refunded",
            "cancelled",
            "disputed",
            "void",
        ].includes(
            replacementTicket.status,
        )
    ) {
        throw new Error(
            "reseller_payout_ticket_not_eligible",
        )
    }

    if (
        payout.stripeRefundId
    ) {
        const existingRefund =
            await stripe.refunds.retrieve(
                payout.stripeRefundId,
            )

        return reconcileResellerPayoutRefund(
            existingRefund,
        )
    }

    const claimedPayout =
        await ResellerPayout.findOneAndUpdate(
            {
                _id:
                    payout._id,

                status: {
                    $in: [
                        "pending",
                        "eligible",
                        "failed",
                    ],
                },

                eligibleAt: {
                    $lte:
                        new Date(),
                },
            },

            {
                $set: {
                    status:
                        "processing",

                    processingStartedAt:
                        new Date(),

                    failedAt:
                        null,

                    failureReason:
                        null,
                },
            },

            {
                new:
                    true,
            },
        )

    if (!claimedPayout) {
        payout =
            await ResellerPayout.findById(
                payoutId,
            )

        if (
            payout?.status ===
            "succeeded"
        ) {
            return {
                payoutId:
                    payout._id.toString(),

                status:
                    payout.status,

                stripeRefundId:
                    payout.stripeRefundId,

                duplicate:
                    true,
            }
        }

        throw new Error(
            "reseller_payout_processing_conflict",
        )
    }

    try {
        // A retry after a failure may find that Stripe already made this
        // refund (for example, the earlier attempt timed out after Stripe
        // had accepted it). Record that refund instead of paying twice.
        const existingRefunds =
            await stripe.refunds.list({
                payment_intent:
                    claimedPayout
                        .sellerPaymentIntentId,

                limit:
                    100,
            })

        const alreadyRefunded =
            findRefundForResellerPayout(
                existingRefunds.data,
                claimedPayout._id.toString(),
            )

        if (alreadyRefunded) {
            await ResellerPayout.updateOne(
                {
                    _id:
                        claimedPayout._id,

                    stripeRefundId:
                        null,
                },

                {
                    $set: {
                        stripeRefundId:
                            alreadyRefunded.id,
                    },
                },
            )

            return reconcileResellerPayoutRefund(
                alreadyRefunded,
            )
        }

        const refund =
            await stripe.refunds.create(
                {
                    payment_intent:
                        claimedPayout
                            .sellerPaymentIntentId,

                    amount:
                        claimedPayout.amount,

                    metadata: {
                        refundType:
                            "reseller_payout",

                        resellerPayoutId:
                            claimedPayout
                                ._id.toString(),

                        resaleOrderId:
                            claimedPayout
                                .resaleOrderId
                                .toString(),

                        listingId:
                            claimedPayout
                                .listingId
                                .toString(),

                        sellerId:
                            claimedPayout
                                .sellerId
                                .toString(),
                    },
                },

                {
                    idempotencyKey:
                        claimedPayout
                            .idempotencyKey,
                },
            )

        await ResellerPayout.updateOne(
            {
                _id:
                    claimedPayout._id,

                stripeRefundId:
                    null,
            },

            {
                $set: {
                    stripeRefundId:
                        refund.id,
                },
            },
        )

        return reconcileResellerPayoutRefund(
            refund,
        )
    } catch (error) {
        await ResellerPayout.updateOne(
            {
                _id:
                    claimedPayout._id,

                status:
                    "processing",
            },

            {
                $set: {
                    status:
                        "failed",

                    failedAt:
                        new Date(),

                    failureReason:
                        error instanceof Error
                            ? error.message
                            : "reseller_payout_failed",
                },

                $inc: {
                    failureCount:
                        1,
                },
            },
        )

        await syncNotifications("reseller_payout", claimedPayout._id)

        throw error
    }
}