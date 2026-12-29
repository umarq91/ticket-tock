import mongoose from "mongoose"

import {
    loadEnvConfig,
} from "@next/env"

import Order from "@/models/Order"
import Ticket from "@/models/Ticket"

async function backfillTicketAcquisition() {
    loadEnvConfig(
        process.cwd(),
    )

    const mongoUri =
        process.env.MONGODB_URI

    if (!mongoUri) {
        throw new Error(
            "MONGODB_URI is not configured.",
        )
    }

    await mongoose.connect(
        mongoUri,
    )

    const tickets =
        await Ticket.find({
            $or: [
                {
                    acquisitionPrice: {
                        $exists:
                            false,
                    },
                },
                {
                    acquisitionPaymentIntentId: {
                        $exists:
                            false,
                    },
                },
                {
                    resaleGeneration: {
                        $exists:
                            false,
                    },
                },
            ],
        })
            .select(
                "_id orderId orderItemIndex",
            )
            .lean()

    let updated =
        0

    let skipped =
        0

    for (
        const ticket of
        tickets
    ) {
        const order =
            await Order.findById(
                ticket.orderId,
            )
                .select(
                    "items stripePaymentIntentId",
                )
                .lean()

        const item =
            order?.items[
            ticket.orderItemIndex
            ]

        if (
            !order ||
            !item ||
            !order.stripePaymentIntentId
        ) {
            skipped += 1

            console.warn(
                `Skipped ticket ${ticket._id.toString()}`,
            )

            continue
        }

        await Ticket.updateOne(
            {
                _id:
                    ticket._id,
            },

            {
                $set: {
                    previousTicketId:
                        null,

                    resaleListingId:
                        null,

                    resaleGeneration:
                        0,

                    replacementTicketId:
                        null,

                    resoldAt:
                        null,

                    acquisitionPrice:
                        item.unitPrice,

                    acquisitionPaymentIntentId:
                        order.stripePaymentIntentId,
                },
            },
        )

        updated += 1
    }

    console.log({
        found:
            tickets.length,

        updated,

        skipped,
    })
}

backfillTicketAcquisition()
    .catch(
        (error) => {
            console.error(
                "Ticket acquisition backfill failed:",
                error,
            )

            process.exitCode =
                1
        },
    )
    .finally(
        async () => {
            await mongoose.connection.close()
        },
    )