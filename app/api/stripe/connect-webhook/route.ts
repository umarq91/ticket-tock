import type {
    NextRequest,
} from "next/server"

import {
    NextResponse,
} from "next/server"

import {
    syncPromoterAccount,
} from "@/lib/commerce/syncPromoterAccount"

import {
    dbConnect,
} from "@/lib/dbConnect"

import {
    stripe,
} from "@/lib/stripe"

import StripeWebhookEvent from "@/models/StripeWebhookEvent"

export const runtime =
    "nodejs"

const WEBHOOK_PROCESSING_TIMEOUT_MS =
    10 * 60 * 1000

const ACCOUNT_EVENT_TYPES =
    new Set([
        "v2.core.account.created",
        "v2.core.account.updated",
        "v2.core.account.closed",

        "v2.core.account[configuration.recipient].updated",

        "v2.core.account[configuration.recipient].capability_status_updated",

        "v2.core.account[requirements].updated",

        "v2.core.account[future_requirements].updated",

        "v2.core.account[identity].updated",

        "v2.core.account[defaults].updated",
    ])

function getRelatedObjectId(
    notification: unknown,
) {
    if (
        !notification ||
        typeof notification !==
        "object" ||
        !(
            "related_object" in
            notification
        )
    ) {
        return null
    }

    const relatedObject =
        notification.related_object

    if (
        !relatedObject ||
        typeof relatedObject !==
        "object" ||
        !("id" in relatedObject) ||
        typeof relatedObject.id !==
        "string"
    ) {
        return null
    }

    return relatedObject.id
}

export async function POST(
    request: NextRequest,
) {
    const signature =
        request.headers.get(
            "stripe-signature",
        )

    const webhookSecret =
        process.env
            .STRIPE_CONNECT_WEBHOOK_SECRET

    if (
        !signature ||
        !webhookSecret
    ) {
        return NextResponse.json(
            {
                received: false,
            },
            {
                status: 400,
            },
        )
    }

    const rawBody =
        await request.text()

    let notification:
        ReturnType<
            typeof stripe.parseEventNotification
        >

    try {
        notification =
            stripe.parseEventNotification(
                rawBody,
                signature,
                webhookSecret,
            )
    } catch (error) {
        console.error(
            "Invalid Stripe Connect event notification:",
            error,
        )

        return NextResponse.json(
            {
                received: false,
            },
            {
                status: 400,
            },
        )
    }

    if (
        !ACCOUNT_EVENT_TYPES.has(
            notification.type,
        )
    ) {
        return NextResponse.json({
            received: true,
            ignored: true,
        })
    }

    const accountId =
        getRelatedObjectId(
            notification,
        )

    if (!accountId) {
        console.error(
            "Stripe Connect notification has no related Account ID:",
            notification.id,
        )

        return NextResponse.json(
            {
                received: false,
                error:
                    "account_id_missing",
            },
            {
                status: 400,
            },
        )
    }

    await dbConnect()

    const existing =
        await StripeWebhookEvent.findOne({
            stripeEventId:
                notification.id,
        })

    if (
        existing?.status ===
        "processed"
    ) {
        return NextResponse.json({
            received: true,
            duplicate: true,
        })
    }

    const staleBefore =
        new Date(
            Date.now() -
            WEBHOOK_PROCESSING_TIMEOUT_MS,
        )

    let webhookRecord:
        typeof existing = null

    if (!existing) {
        try {
            webhookRecord =
                await StripeWebhookEvent.create({
                    stripeEventId:
                        notification.id,

                    type:
                        notification.type,

                    status:
                        "processing",

                    attempts:
                        1,

                    errorMessage:
                        null,

                    processedAt:
                        null,

                    stripeCreatedAt:
                        new Date(
                            notification.created,
                        ),
                })
        } catch (error) {
            const duplicateKey =
                error !== null &&
                typeof error ===
                "object" &&
                "code" in error &&
                error.code === 11000

            if (duplicateKey) {
                return NextResponse.json(
                    {
                        received: false,
                        processing: true,
                    },
                    {
                        status: 409,
                    },
                )
            }

            console.error(
                "Stripe Connect webhook record creation failed:",
                error,
            )

            return NextResponse.json(
                {
                    received: false,
                },
                {
                    status: 500,
                },
            )
        }
    } else if (
        existing.status ===
        "processing"
    ) {
        webhookRecord =
            await StripeWebhookEvent.findOneAndUpdate(
                {
                    _id:
                        existing._id,

                    status:
                        "processing",

                    updatedAt: {
                        $lte:
                            staleBefore,
                    },
                },
                {
                    $inc: {
                        attempts:
                            1,
                    },

                    $set: {
                        errorMessage:
                            null,

                        processedAt:
                            null,
                    },
                },
                {
                    new:
                        true,
                },
            )

        if (!webhookRecord) {
            return NextResponse.json(
                {
                    received: false,
                    processing: true,
                },
                {
                    status: 409,
                },
            )
        }
    } else {
        webhookRecord =
            await StripeWebhookEvent.findOneAndUpdate(
                {
                    _id:
                        existing._id,

                    status:
                        "failed",
                },
                {
                    $set: {
                        status:
                            "processing",

                        errorMessage:
                            null,

                        processedAt:
                            null,
                    },

                    $inc: {
                        attempts:
                            1,
                    },
                },
                {
                    new:
                        true,
                },
            )

        if (!webhookRecord) {
            return NextResponse.json(
                {
                    received: false,
                    processing: true,
                },
                {
                    status: 409,
                },
            )
        }
    }

    if (!webhookRecord) {
        return NextResponse.json(
            {
                received: false,
            },
            {
                status: 500,
            },
        )
    }

    try {
        const stripeAccount =
            await stripe.v2.core.accounts.retrieve(
                accountId,
                {
                    include: [
                        "configuration.recipient",
                        "identity",
                        "defaults",
                        "requirements",
                        "future_requirements",
                    ],
                },
            )

        await syncPromoterAccount(
            stripeAccount,
        )

        webhookRecord.status =
            "processed"

        webhookRecord.processedAt =
            new Date()

        webhookRecord.errorMessage =
            null

        await webhookRecord.save()

        return NextResponse.json({
            received: true,
        })
    } catch (error) {
        console.error(
            "Stripe Connect webhook processing failed:",
            error,
        )

        webhookRecord.status =
            "failed"

        webhookRecord.errorMessage =
            error instanceof Error
                ? error.message
                : "Unknown Connect webhook error"

        await webhookRecord.save()

        return NextResponse.json(
            {
                received: false,
            },
            {
                status: 500,
            },
        )
    }
}