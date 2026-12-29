import {
    Schema,
    model,
    models,
    type Model,
    type Types,
} from "mongoose"

import {
    COMMERCE_CURRENCIES,
    RESALE_LISTING_STATUSES,
    type CommerceCurrency,
    type ResaleListingStatus,
} from "@/types/commerce"

export interface IResaleListing {
    ticketId:
    Types.ObjectId

    replacementTicketId:
    | Types.ObjectId
    | null

    sellerId:
    Types.ObjectId

    buyerId:
    | Types.ObjectId
    | null

    promoterId:
    Types.ObjectId

    eventId:
    Types.ObjectId

    ticketTierId:
    Types.ObjectId

    currency:
    CommerceCurrency

    maximumPrice: number

    originalListingPrice:
    number

    currentPrice: number

    minimumPrice: number

    processingFee:
    | number
    | null

    resaleCommissionRateBps:
    number

    resaleCommission:
    number

    estimatedProcessingFee:
    number

    sellerProceeds:
    number

    customerServiceFeeRateBps:
    number

    customerServiceFee:
    number

    buyerTotal: number

    sellerPaymentIntentId:
    string

    status:
    ResaleListingStatus

    idempotencyKey: string

    pricingScheduleId:
    | Types.ObjectId
    | null

    reservationId:
    | string
    | null

    reservedBy:
    | Types.ObjectId
    | null

    reservationExpiresAt:
    | Date
    | null

    resaleOrderId:
    | Types.ObjectId
    | null

    listedAt: Date

    soldAt:
    | Date
    | null

    cancelledAt:
    | Date
    | null

    expiredAt:
    | Date
    | null

    createdAt: Date
    updatedAt: Date
}

const ResaleListingSchema =
    new Schema<IResaleListing>(
        {
            ticketId: {
                type:
                    Schema.Types.ObjectId,
                ref:
                    "Ticket",
                required:
                    true,
                index:
                    true,
            },

            replacementTicketId: {
                type:
                    Schema.Types.ObjectId,
                ref:
                    "Ticket",
                default:
                    null,
            },

            sellerId: {
                type:
                    Schema.Types.ObjectId,
                ref:
                    "User",
                required:
                    true,
                index:
                    true,
            },

            buyerId: {
                type:
                    Schema.Types.ObjectId,
                ref:
                    "User",
                default:
                    null,
                index:
                    true,
            },

            promoterId: {
                type:
                    Schema.Types.ObjectId,
                ref:
                    "User",
                required:
                    true,
                index:
                    true,
            },

            eventId: {
                type:
                    Schema.Types.ObjectId,
                ref:
                    "Event",
                required:
                    true,
                index:
                    true,
            },

            ticketTierId: {
                type:
                    Schema.Types.ObjectId,
                ref:
                    "TicketTier",
                required:
                    true,
                index:
                    true,
            },

            currency: {
                type:
                    String,
                enum:
                    COMMERCE_CURRENCIES,
                required:
                    true,
            },

            maximumPrice: {
                type:
                    Number,
                required:
                    true,
                min:
                    1,
            },

            originalListingPrice: {
                type:
                    Number,
                required:
                    true,
                min:
                    1,
            },

            currentPrice: {
                type:
                    Number,
                required:
                    true,
                min:
                    1,
            },

            minimumPrice: {
                type:
                    Number,
                required:
                    true,
                min:
                    1,
            },

            processingFee: {
                type:
                    Number,
                default:
                    null,
                min:
                    0,
            },

            resaleCommissionRateBps: {
                type:
                    Number,
                required:
                    true,
                default:
                    2000,
                min:
                    0,
                max:
                    10000,
            },

            resaleCommission: {
                type:
                    Number,
                required:
                    true,
                min:
                    0,
            },

            estimatedProcessingFee: {
                type:
                    Number,
                required:
                    true,
                default:
                    0,
                min:
                    0,
            },

            sellerProceeds: {
                type:
                    Number,
                required:
                    true,
                min:
                    1,
            },

            customerServiceFeeRateBps: {
                type:
                    Number,
                required:
                    true,
                min:
                    0,
                max:
                    10000,
            },

            customerServiceFee: {
                type:
                    Number,
                required:
                    true,
                default:
                    0,
                min:
                    0,
            },

            buyerTotal: {
                type:
                    Number,
                required:
                    true,
                min:
                    1,
            },

            sellerPaymentIntentId: {
                type:
                    String,
                required:
                    true,
                trim:
                    true,
            },

            status: {
                type:
                    String,
                enum:
                    RESALE_LISTING_STATUSES,
                required:
                    true,
                default:
                    "active",
                index:
                    true,
            },

            idempotencyKey: {
                type:
                    String,
                required:
                    true,
                unique:
                    true,
                trim:
                    true,
            },


            pricingScheduleId: {
                type:
                    Schema.Types.ObjectId,
                ref:
                    "PriceDropSchedule",
                default:
                    null,
            },

            reservationId: {
                type:
                    String,
                default:
                    null,
                trim:
                    true,
            },

            reservedBy: {
                type:
                    Schema.Types.ObjectId,
                ref:
                    "User",
                default:
                    null,
            },

            reservationExpiresAt: {
                type:
                    Date,
                default:
                    null,
                index:
                    true,
            },

            resaleOrderId: {
                type:
                    Schema.Types.ObjectId,
                ref:
                    "ResaleOrder",
                default:
                    null,
            },

            listedAt: {
                type:
                    Date,
                required:
                    true,
                default:
                    Date.now,
            },

            soldAt: {
                type:
                    Date,
                default:
                    null,
            },

            cancelledAt: {
                type:
                    Date,
                default:
                    null,
            },

            expiredAt: {
                type:
                    Date,
                default:
                    null,
            },
        },
        {
            timestamps:
                true,
            versionKey:
                false,
        },
    )

ResaleListingSchema.pre(
    "validate",
    function () {
        if (
            this.originalListingPrice >
            this.maximumPrice
        ) {
            this.invalidate(
                "originalListingPrice",
                "The listing price cannot exceed the seller's acquisition price.",
            )
        }

        if (
            this.currentPrice >
            this.originalListingPrice
        ) {
            this.invalidate(
                "currentPrice",
                "The current price cannot exceed the original listing price.",
            )
        }

        if (
            this.minimumPrice >
            this.currentPrice
        ) {
            this.invalidate(
                "minimumPrice",
                "The minimum price cannot exceed the current price.",
            )
        }

        if (
            this.sellerProceeds >
            this.currentPrice
        ) {
            this.invalidate(
                "sellerProceeds",
                "Seller proceeds cannot exceed the resale price.",
            )
        }

        if (
            this.buyerTotal <
            this.currentPrice
        ) {
            this.invalidate(
                "buyerTotal",
                "The buyer total cannot be below the resale price.",
            )
        }
    },
)

ResaleListingSchema.index({
    eventId:
        1,
    status:
        1,
    currentPrice:
        1,
    listedAt:
        -1,
})

ResaleListingSchema.index({
    sellerId:
        1,
    status:
        1,
    createdAt:
        -1,
})

ResaleListingSchema.index(
    {
        ticketId:
            1,
    },
    {
        unique:
            true,

        partialFilterExpression: {
            status: {
                $in: [
                    "active",
                    "reserved",
                ],
            },
        },
    },
)

const ResaleListing =
    (models.ResaleListing as
        | Model<IResaleListing>
        | undefined) ??
    model<IResaleListing>(
        "ResaleListing",
        ResaleListingSchema,
    )

export default ResaleListing