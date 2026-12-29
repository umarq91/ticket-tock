import mongoose, {
    Types,
} from "mongoose"

import type {
    NextRequest,
} from "next/server"

import {
    z,
} from "zod"

import {
    auth,
} from "@/auth"

import {
    apiError,
    apiSuccess,
} from "@/lib/api/apiResponse"

import {
    RESALE_BUYER_FEE_RATE_BPS,
    RESALE_EVENT_FIELDS,
    RESALE_SELLER_FEE_RATE_BPS,
    calculateResaleFees,
    isEventOpenForResale,
} from "@/lib/commerce/resaleRules"

import {
    dbConnect,
} from "@/lib/dbConnect"

import {
    ensurePriceDropScheduleIndexes,
} from "@/lib/pricing/ensurePriceDropScheduleIndexes"

import {
    planResalePriceDrop,
} from "@/lib/pricing/planResalePriceDrop"

import {
    newResalePriceDropSchedule,
} from "@/lib/pricing/resalePriceDrops"

import {
    TICKET_PRICING_OPTIONS,
} from "@/types/price-drop"

import Event from "@/models/Event"
import {
  RESALE_ENABLED,
} from "@/lib/features"
import ResaleListing from "@/models/ResaleListing"
import Ticket from "@/models/Ticket"
import Order from "@/models/Order"
import Payment from "@/models/Payment"

const listingSchema =
    z.object({
        ticketId:
            z.string()
                .trim()
                .min(1),

        listingPrice:
            z.number()
                .int()
                .min(1),

        minimumPrice:
            z.number()
                .int()
                .min(1),

        // The promoters' pricing strategies: Fixed Price, or a schedule of
        // drops from listingPrice down to minimumPrice.
        pricingStrategy:
            z.enum(
                TICKET_PRICING_OPTIONS,
            )
                .optional()
                .default(
                    "fixed_price",
                ),

        idempotencyKey:
            z.string()
                .trim()
                .min(16)
                .max(200),
    })

export async function POST(
    request: NextRequest,
) {
    if (!RESALE_ENABLED) {
        return apiError(
            "resale_unavailable",
            404,
        )
    }

    const session =
        await auth()

    if (
        !session?.user?.id
    ) {
        return apiError(
            "authentication_required",
            401,
        )
    }

    let body: unknown

    try {
        body =
            await request.json()
    } catch {
        return apiError(
            "invalid_json",
            400,
        )
    }

    const validation =
        listingSchema.safeParse(
            body,
        )

    if (!validation.success) {
        return apiError(
            "validation_failed",
            422,
            validation.error.flatten(),
        )
    }

    const {
        ticketId,
        listingPrice,
        minimumPrice,
        pricingStrategy,
        idempotencyKey,
    } = validation.data

    if (
        !Types.ObjectId.isValid(
            ticketId,
        )
    ) {
        return apiError(
            "invalid_ticket_id",
            400,
        )
    }

    if (
        minimumPrice >
        listingPrice
    ) {
        return apiError(
            "minimum_price_above_listing_price",
            422,
        )
    }

    await dbConnect()

    const existingListing =
        await ResaleListing.findOne({
            idempotencyKey:
                `resale-listing:${idempotencyKey}`,
        })
            .select(
                "_id status currentPrice currency sellerProceeds",
            )
            .lean()

    if (existingListing) {
        return apiSuccess({
            listing: {
                id:
                    existingListing
                        ._id.toString(),

                status:
                    existingListing.status,

                currentPrice:
                    existingListing.currentPrice,

                currency:
                    existingListing.currency,

                sellerProceeds:
                    existingListing.sellerProceeds,
            },

            duplicate:
                true,
        })
    }

    const ticket =
        await Ticket.findOne({
            _id:
                new Types.ObjectId(
                    ticketId,
                ),

            customerId:
                new Types.ObjectId(
                    session.user.id,
                ),
        })
            .select(
                [
                    "_id",
                    "customerId",
                    "promoterId",
                    "eventId",
                    "ticketTierId",
                    "status",
                    "acquisitionPrice",
                    "acquisitionPaymentIntentId",
                    "orderId",
                    "orderItemIndex",
                ].join(" "),
            )
            .lean()

    if (!ticket) {
        return apiError(
            "ticket_not_found",
            404,
        )
    }

    if (
        ticket.status !==
        "active"
    ) {
        return apiError(
            "ticket_not_resellable",
            409,
        )
    }

    const [
        event,
        sourceOrder,
        sourcePayment,
    ] = await Promise.all([
        Event.findById(
            ticket.eventId,
        )
            .select(
                RESALE_EVENT_FIELDS,
            )
            .lean(),

        Order.findById(
            ticket.orderId,
        )
            .select(
                "currency items.unitPrice",
            )
            .lean(),

        Payment.findOne({
            orderId:
                ticket.orderId,
        })
            .select(
                "stripePaymentIntentId",
            )
            .lean(),
    ])

    if (!sourceOrder) {
        return apiError(
            "ticket_order_not_found",
            409,
        )
    }

    const sourceOrderItem =
        sourceOrder.items?.[
        ticket.orderItemIndex
        ]

    const acquisitionPrice =
        typeof ticket
            .acquisitionPrice ===
            "number" &&
            Number.isSafeInteger(
                ticket.acquisitionPrice,
            ) &&
            ticket.acquisitionPrice >
            0
            ? ticket.acquisitionPrice
            : typeof sourceOrderItem
                ?.unitPrice ===
                "number" &&
                Number.isSafeInteger(
                    sourceOrderItem.unitPrice,
                ) &&
                sourceOrderItem.unitPrice >
                0
                ? sourceOrderItem.unitPrice
                : null

    const acquisitionPaymentIntentId =
        ticket
            .acquisitionPaymentIntentId ??
        sourcePayment
            ?.stripePaymentIntentId ??
        null

    if (
        acquisitionPrice ===
        null ||
        !acquisitionPaymentIntentId
    ) {
        return apiError(
            "ticket_acquisition_data_missing",
            409,
        )
    }

    if (
        listingPrice >
        acquisitionPrice
    ) {
        return apiError(
            "listing_price_above_acquisition_price",
            422,
        )
    }

    const now =
        new Date()

    if (
        !isEventOpenForResale(
            event,
            now,
        )
    ) {
        return apiError(
            "event_not_resellable",
            409,
        )
    }

    const pricingPlan =
        planResalePriceDrop({
            kind:
                "tickettock",
            pricingStrategy,
            originalPrice:
                listingPrice,
            minimumPrice,
            eventStartsAt:
                new Date(
                    event!.startsAt,
                ),
            now,
        })

    if (!pricingPlan.ok) {
        return apiError(
            pricingPlan.error,
            422,
        )
    }

    if (pricingPlan.schedule) {
        await ensurePriceDropScheduleIndexes()
    }

    const customerServiceFeeRateBps =
        RESALE_BUYER_FEE_RATE_BPS

    const resaleCommissionRateBps =
        RESALE_SELLER_FEE_RATE_BPS

    const {
        sellerFee:
            resaleCommission,
        buyerFee:
            customerServiceFee,
        sellerProceeds,
        buyerTotal,
    } = calculateResaleFees(
        listingPrice,
    )

    const estimatedProcessingFee =
        0

    if (
        sellerProceeds <= 0
    ) {
        return apiError(
            "resale_price_too_low",
            422,
        )
    }

    const databaseSession =
        await mongoose.startSession()

    try {
        await databaseSession.withTransaction(
            async () => {
                const lockedTicket =
                    await Ticket.findOneAndUpdate(
                        {
                            _id:
                                ticket._id,

                            customerId:
                                ticket.customerId,

                            status:
                                "active",
                        },

                        {
                            $set: {
                                status:
                                    "listed_for_resale",

                                acquisitionPrice,

                                acquisitionPaymentIntentId,
                            },
                        },

                        {
                            new:
                                true,

                            session:
                                databaseSession,
                        },
                    )

                if (!lockedTicket) {
                    throw new Error(
                        "ticket_listing_conflict",
                    )
                }

                const listing =
                    new ResaleListing({
                        ticketId:
                            ticket._id,

                        replacementTicketId:
                            null,

                        sellerId:
                            ticket.customerId,

                        buyerId:
                            null,

                        promoterId:
                            ticket.promoterId,

                        eventId:
                            ticket.eventId,

                        ticketTierId:
                            ticket.ticketTierId,

                        currency:
                            sourceOrder.currency,

                        maximumPrice:
                            acquisitionPrice,

                        originalListingPrice:
                            listingPrice,

                        currentPrice:
                            listingPrice,

                        minimumPrice,

                        resaleCommissionRateBps,

                        resaleCommission,

                        estimatedProcessingFee,

                        sellerProceeds,

                        customerServiceFeeRateBps,

                        customerServiceFee,

                        buyerTotal,

                        sellerPaymentIntentId:
                            acquisitionPaymentIntentId,

                        status:
                            "active",

                        idempotencyKey:
                            `resale-listing:${idempotencyKey}`,

                        pricingScheduleId:
                            null,

                        reservationId:
                            null,

                        reservedBy:
                            null,

                        reservationExpiresAt:
                            null,

                        resaleOrderId:
                            null,

                        listedAt:
                            now,

                        soldAt:
                            null,

                        cancelledAt:
                            null,

                        expiredAt:
                            null,
                    })

                // Same price-drop schedule as a promoter's ticket type.
                const schedule =
                    newResalePriceDropSchedule({
                        kind:
                            "tickettock",
                        plan:
                            pricingPlan,
                        listingId:
                            listing._id,
                        sellerId:
                            ticket.customerId,
                    })

                if (schedule) {
                    listing.pricingScheduleId =
                        schedule._id

                    await schedule.save({
                        session:
                            databaseSession,
                    })
                }

                await listing.save({
                    session:
                        databaseSession,
                })
            },
        )

        const listing =
            await ResaleListing.findOne({
                idempotencyKey:
                    `resale-listing:${idempotencyKey}`,
            })

        if (!listing) {
            throw new Error(
                "resale_listing_not_created",
            )
        }

        return apiSuccess(
            {
                listing: {
                    id:
                        listing._id.toString(),

                    status:
                        listing.status,

                    currentPrice:
                        listing.currentPrice,

                    minimumPrice:
                        listing.minimumPrice,

                    maximumPrice:
                        listing.maximumPrice,

                    sellerProceeds:
                        listing.sellerProceeds,

                    customerServiceFee:
                        listing.customerServiceFee,

                    buyerTotal:
                        listing.buyerTotal,

                    currency:
                        listing.currency,

                    pricingStrategy,
                },
            },
            201,
        )
    } catch (error) {
        const code =
            error instanceof Error
                ? error.message
                : "resale_listing_failed"

        if (
            code ===
            "ticket_listing_conflict"
        ) {
            return apiError(
                code,
                409,
            )
        }

        console.error(
            "Resale listing creation failed:",
            error,
        )

        return apiError(
            "resale_listing_failed",
            500,
        )
    } finally {
        await databaseSession.endSession()
    }
}