import {
    Schema,
    model,
    models,
    type Model,
    type Types,
} from "mongoose"

import {
    COMMERCE_CURRENCIES,
    RESALE_ORDER_STATUSES,
    type CommerceCurrency,
    type ResaleOrderStatus,
} from "@/types/commerce"

export interface IResaleOrder {
    orderNumber: string

    idempotencyKey: string

    listingId:
    Types.ObjectId

    sourceTicketId:
    Types.ObjectId

    replacementTicketId:
    | Types.ObjectId
    | null

    sellerId:
    Types.ObjectId

    buyerId:
    Types.ObjectId

    promoterId:
    Types.ObjectId

    eventId:
    Types.ObjectId

    ticketTierId:
    Types.ObjectId

    currency:
    CommerceCurrency

    ticketPrice: number

    customerServiceFeeRateBps:
    number

    customerServiceFee:
    number

    resaleCommissionRateBps:
    number

    resaleCommission:
    number

    estimatedProcessingFee:
    number

    processingFee:
    | number
    | null

    estimatedSellerProceeds:
    number

    sellerProceeds:
    | number
    | null

    total: number

    refundedAmount: number

    disputedAmount: number

    status:
    ResaleOrderStatus

    stripeCheckoutSessionId:
    | string
    | null

    stripePaymentIntentId:
    | string
    | null

    stripeChargeId:
    | string
    | null

    stripeBalanceTransactionId:
    | string
    | null

    buyerEmail: string

    expiresAt: Date

    paidAt:
    | Date
    | null

    cancelledAt:
    | Date
    | null

    refundedAt:
    | Date
    | null

    createdAt: Date
    updatedAt: Date
}

const ResaleOrderSchema =
    new Schema<IResaleOrder>(
        {
            orderNumber: {
                type:
                    String,
                required:
                    true,
                unique:
                    true,
                trim:
                    true,
                uppercase:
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

            listingId: {
                type:
                    Schema.Types.ObjectId,
                ref:
                    "ResaleListing",
                required:
                    true,
                index:
                    true,
            },

            sourceTicketId: {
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
                required:
                    true,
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
            },

            currency: {
                type:
                    String,
                enum:
                    COMMERCE_CURRENCIES,
                required:
                    true,
            },

            ticketPrice: {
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

            resaleCommissionRateBps: {
                type:
                    Number,
                required:
                    true,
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

            processingFee: {
                type:
                    Number,
                default:
                    null,
                min:
                    0,
            },

            estimatedSellerProceeds: {
                type:
                    Number,
                required:
                    true,
                min:
                    1,
            },

            sellerProceeds: {
                type:
                    Number,
                default:
                    null,
                min:
                    0,
            },

            total: {
                type:
                    Number,
                required:
                    true,
                min:
                    1,
            },

            refundedAmount: {
                type:
                    Number,
                required:
                    true,
                default:
                    0,
                min:
                    0,
            },

            disputedAmount: {
                type:
                    Number,
                required:
                    true,
                default:
                    0,
                min:
                    0,
            },

            status: {
                type:
                    String,
                enum:
                    RESALE_ORDER_STATUSES,
                required:
                    true,
                default:
                    "pending",
                index:
                    true,
            },

            stripeCheckoutSessionId: {
                type:
                    String,
                default:
                    null,
            },

            stripePaymentIntentId: {
                type:
                    String,
                default:
                    null,
            },

            stripeChargeId: {
                type:
                    String,
                default:
                    null,
            },

            stripeBalanceTransactionId: {
                type:
                    String,
                default:
                    null,
            },

            buyerEmail: {
                type:
                    String,
                required:
                    true,
                lowercase:
                    true,
                trim:
                    true,
            },

            expiresAt: {
                type:
                    Date,
                required:
                    true,
                index:
                    true,
            },

            paidAt: {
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

            refundedAt: {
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

ResaleOrderSchema.index({
    buyerId:
        1,
    status:
        1,
    createdAt:
        -1,
})

ResaleOrderSchema.index({
    sellerId:
        1,
    status:
        1,
    createdAt:
        -1,
})

for (
    const field of [
        "stripeCheckoutSessionId",
        "stripePaymentIntentId",
        "stripeChargeId",
    ] as const
) {
    ResaleOrderSchema.index(
        {
            [field]:
                1,
        },
        {
            unique:
                true,

            partialFilterExpression: {
                [field]: {
                    $type:
                        "string",
                },
            },
        },
    )
}

const ResaleOrder =
    (models.ResaleOrder as
        | Model<IResaleOrder>
        | undefined) ??
    model<IResaleOrder>(
        "ResaleOrder",
        ResaleOrderSchema,
    )

export default ResaleOrder