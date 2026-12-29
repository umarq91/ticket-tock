import mongoose, {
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
import {
    buildPriceDropStrategy,
} from "@/lib/pricing/buildPriceDropStrategy"
import {
    calculateNextDropAt,
} from "@/lib/pricing/calculateNextDropAt"
import {
    toMinorUnits,
} from "@/lib/pricing/currencyUnits"
import {
    translateLocalizedFields,
} from "@/lib/translation/deepl"
import {
    createTicketTierSchema,
    validateTicketTierScheduleAgainstEvent,
} from "@/lib/validation/ticketTier"
import { getAllowedTicketCurrencies } from "@/lib/commerce/allowedTicketCurrencies"
import { updateTicketTierForActor } from "@/lib/events/updateTicketTier"
import {
  authorizeEventAccess,
} from "@/lib/team/access"
import Event from "@/models/Event"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import TicketTier from "@/models/TicketTier"

interface TicketTierItemRouteProps {
    params: Promise<{
        eventId: string
        ticketTierId: string
    }>
}

const EDITABLE_EVENT_STATUSES = [
    "draft",
    "rejected",
    "published",
    "paused",
]

export async function PATCH(
    request: NextRequest,
    {
        params,
    }: TicketTierItemRouteProps,
) {
    const session =
        await auth()

    if (!session?.user?.id) {
        return apiError(
            "authentication_required",
            401,
        )
    }

    const {
        eventId,
        ticketTierId,
    } = await params

    return updateTicketTierForActor({
        request,
        eventId,
        ticketTierId,
        actor: {
            id: session.user.id,
            role: session.user.role,
            promoterStatus:
                session.user.promoterStatus,
        },
    })
}

export async function DELETE(
    _request: NextRequest,
    {
        params,
    }: TicketTierItemRouteProps,
) {
    const session =
        await auth()

    if (!session?.user?.id) {
        return apiError(
            "authentication_required",
            401,
        )
    }

    const {
        eventId,
        ticketTierId,
    } = await params

    if (
        !Types.ObjectId.isValid(
            eventId,
        ) ||
        !Types.ObjectId.isValid(
            ticketTierId,
        )
    ) {
        return apiError(
            "invalid_ticket_tier_id",
            400,
        )
    }

    await dbConnect()

    const event =
        await Event.findById(
            eventId,
        )
            .select(
                "_id promoterId status",
            )
            .lean()

    if (!event) {
        return apiError(
            "event_not_found",
            404,
        )
    }

    // Admin, the owner, or a team member with prices.edit
    // (Cantina item 6).
    const authorized =
        await authorizeEventAccess({
            userId:
                session.user.id,
            eventId,
            permission:
                "prices.edit",
        })

    if (!authorized.ok) {
        return apiError(
            authorized.error,
            authorized.status,
        )
    }

    if (
        !EDITABLE_EVENT_STATUSES.includes(
            event.status,
        )
    ) {
        return apiError(
            "event_not_editable",
            409,
        )
    }

    const tier =
        await TicketTier.findOne({
            _id:
                ticketTierId,

            eventId:
                event._id,
        })
            .select(
                "_id soldQuantity reservedQuantity",
            )
            .lean()

    if (!tier) {
        return apiError(
            "ticket_tier_not_found",
            404,
        )
    }

    if (
        tier.soldQuantity > 0 ||
        tier.reservedQuantity > 0
    ) {
        return apiError(
            "ticket_tier_has_sales",
            409,
        )
    }

    const databaseSession =
        await mongoose.startSession()

    try {
        await databaseSession.withTransaction(
            async () => {
                const protectedTier =
                    await TicketTier.findOne({
                        _id:
                            tier._id,

                        eventId:
                            event._id,

                        $or: [
                            {
                                soldQuantity: {
                                    $gt: 0,
                                },
                            },
                            {
                                reservedQuantity: {
                                    $gt: 0,
                                },
                            },
                        ],
                    })
                        .session(
                            databaseSession,
                        )
                        .select("_id")
                        .lean()

                if (protectedTier) {
                    throw new Error(
                        "ticket_tier_has_sales",
                    )
                }

                await PriceDropSchedule.deleteMany(
                    {
                        ticketTierId:
                            tier._id,
                    },
                    {
                        session:
                            databaseSession,
                    },
                )

                const deletion =
                    await TicketTier.deleteOne(
                        {
                            _id:
                                tier._id,

                            eventId:
                                event._id,
                        },
                        {
                            session:
                                databaseSession,
                        },
                    )

                if (
                    deletion.deletedCount !==
                    1
                ) {
                    throw new Error(
                        "ticket_tier_deletion_conflict",
                    )
                }
            },
        )

        return apiSuccess({
            deleted: true,
            ticketTierId:
                tier._id.toString(),
        })
    } catch (error) {
        const errorCode =
            error instanceof Error
                ? error.message
                : "ticket_tier_deletion_failed"

        if (
            errorCode ===
            "ticket_tier_has_sales"
        ) {
            return apiError(
                errorCode,
                409,
            )
        }

        console.error(
            "Ticket tier deletion error:",
            error,
        )

        return apiError(
            errorCode ===
                "ticket_tier_deletion_conflict"
                ? errorCode
                : "ticket_tier_deletion_failed",
            errorCode ===
                "ticket_tier_deletion_conflict"
                ? 409
                : 500,
        )
    } finally {
        await databaseSession.endSession()
    }
}