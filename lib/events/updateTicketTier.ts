// lib/events/updateTicketTier.ts

import {
  clampPriceDropEndToEventStart,
} from "@/lib/events/salesWindow"
import "server-only"

import mongoose, {
    Types,
} from "mongoose"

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
import {
  authorizeEventAccess,
} from "@/lib/team/access"
import Event from "@/models/Event"
import User from "@/models/User"
import {
    grantPriceDropCredits,
} from "@/lib/pricing/priceDropGuarantee"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import TicketTier from "@/models/TicketTier"


const EDITABLE_EVENT_STATUSES = [
    "draft",
    "rejected",
    "published",
    "paused",
]

export interface TicketTierActor {
    id: string
    role: string
    promoterStatus?: string | null
}

/**
 * Updates a ticket type with the website's rules. Shared by the website
 * route (session sign-in) and the app route (mobile token), so both behave
 * the same. Returns the website's JSON response shape.
 */
export async function updateTicketTierForActor({
    request,
    eventId,
    ticketTierId,
    actor,
}: {
    request: Request
    eventId: string
    ticketTierId: string
    actor: TicketTierActor
}) {
    const session = {
        user: actor,
    }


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

    let requestBody: unknown

    try {
        requestBody =
            await request.json()
    } catch {
        return apiError(
            "invalid_json",
            400,
        )
    }

    const validationResult =
        createTicketTierSchema.safeParse(
            requestBody,
        )

    if (
        !validationResult.success
    ) {
        return apiError(
            "validation_failed",
            422,
            validationResult.error.flatten(),
        )
    }

    await dbConnect()

    const event =
        await Event.findById(
            eventId,
        )
            .select(
                [
                    "_id",
                    "promoterId",
                    "status",
                    "startsAt",
                    "salesStartAt",
                    "salesEndAt",
                    "location.countryCode",
                ].join(" "),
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

    const isAdmin =
        authorized.ok &&
        authorized.access.isAdmin

    if (!authorized.ok) {
        return apiError(
            authorized.error,
            authorized.status,
        )
    }

    // The promoter account (owner) must be approved.
    if (!isAdmin) {
        const owner =
            await User.findById(
                authorized.promoterId,
            )
                .select("promoterStatus")
                .lean()

        if (
            owner?.promoterStatus !==
            "approved"
        ) {
            return apiError(
                "promoter_not_approved",
                403,
            )
        }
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

    const existingTier =
        await TicketTier.findOne({
            _id:
                ticketTierId,

            eventId:
                event._id,
        })

    if (!existingTier) {
        return apiError(
            "ticket_tier_not_found",
            404,
        )
    }

    const input =
        validationResult.data

    const scheduleError =
        validateTicketTierScheduleAgainstEvent({
            ticketTier: input,

            eventSalesStartAt:
                event.salesStartAt,

            eventSalesEndAt:
                event.salesEndAt,
        })

    if (scheduleError) {
        return apiError(
            scheduleError,
            422,
        )
    }

    if (
        input.totalQuantity <
        existingTier.soldQuantity +
        existingTier.reservedQuantity
    ) {
        return apiError(
            "quantity_below_committed",
            409,
        )
    }

    // Only currencies the promoter's payout account can receive.
    const allowedCurrencies =
        await getAllowedTicketCurrencies({
            promoterId:
                event.promoterId.toString(),
            eventCountryCode:
                event.location?.countryCode ??
                null,
        })

    if (
        input.currency !== existingTier.currency &&
        !allowedCurrencies.currencies.includes(
            input.currency,
        )
    ) {
        return apiError(
            "currency_not_supported_for_payouts",
            422,
        )
    }

    const originalPrice =
        toMinorUnits(
            input.originalPrice,
            input.currency,
        )

    const minimumPrice =
        toMinorUnits(
            input.minimumPrice,
            input.currency,
        )

    let sourceLocale =
        input.sourceLocaleHint

    let translatedContent:
        | Awaited<
            ReturnType<
                typeof translateLocalizedFields<{
                    name: string
                    description: string
                }>
            >
        >["content"]
        | null = null

    try {
        const translation =
            await translateLocalizedFields(
                input.content,
                {
                  sourceHint:
                    input.sourceLocaleHint,
                },
            )

        sourceLocale =
            translation.sourceLocale

        translatedContent =
            translation.content
    } catch (error) {
        console.error(
            "Ticket tier retranslation failed:",
            error,
        )
    }

    const sourceContentKey =
        sourceLocale === "en"
            ? "en"
            : sourceLocale ===
                "pt-BR"
                ? "pt"
                : "es"

    const existingContent =
        existingTier
            .toObject()
            .content ?? {}

    const content =
        translatedContent ?? {
            ...existingContent,

            [sourceContentKey]:
                input.content,
        }

    let generatedSchedule:
        | ReturnType<
            typeof buildPriceDropStrategy
        >
        | null = null

    if (
        input.pricingSchedule
    ) {
        generatedSchedule =
            buildPriceDropStrategy({
                strategy:
                    input.pricingSchedule
                        .strategy,

                originalPrice,
                minimumPrice,

                startAt:
                    input.pricingSchedule
                        .startAt,

                // Drops reach the lowest price by the event start; sales
                // may go on after it (Cantina item 2).
                endAt:
                    clampPriceDropEndToEventStart({
                        dropStartAt:
                            input.pricingSchedule
                                .startAt,
                        dropEndAt:
                            input.pricingSchedule
                                .endAt,
                        eventStartsAt:
                            event.startsAt,
                    }),
            })

        if (
            event.status ===
            "published" &&
            generatedSchedule.endAt <=
            new Date()
        ) {
            return apiError(
                "pricing_schedule_already_ended",
                409,
            )
        }
    }

    const databaseSession =
        await mongoose.startSession()

    try {
        let updatedTier:
            | {
                id: string
                pricingScheduleId:
                | string
                | null
                platformCommissionRateBps:
                number
            }
            | undefined

        // The price before and after this edit: an edit that lowers the
        // price on a live event counts as a price drop for the guarantee.
        const priceEdit: {
            before: number | null
            after: number | null
        } = {
            before: null,
            after: null,
        }

        await databaseSession.withTransaction(
            async () => {
                const tier =
                    await TicketTier.findOne({
                        _id:
                            existingTier._id,

                        eventId:
                            event._id,
                    }).session(
                        databaseSession,
                    )

                if (!tier) {
                    throw new Error(
                        "ticket_tier_not_found",
                    )
                }

                if (
                    input.totalQuantity <
                    tier.soldQuantity +
                    tier.reservedQuantity
                ) {
                    throw new Error(
                        "quantity_below_committed",
                    )
                }

                const currencyChanged =
                    tier.currency !==
                    input.currency

                tier.content =
                    content

                tier.sourceLocale =
                    sourceLocale

                tier.translationStatus =
                    translatedContent
                        ? "complete"
                        : "pending"

                tier.currency =
                    input.currency

                tier.originalPrice =
                    originalPrice

                tier.minimumPrice =
                    minimumPrice

                const previousPrice =
                    tier.currentPrice

                tier.currentPrice =
                    currencyChanged ||
                        event.status ===
                        "draft" ||
                        event.status ===
                        "rejected"
                        ? originalPrice
                        : Math.max(
                            minimumPrice,

                            Math.min(
                                tier.currentPrice,
                                originalPrice,
                            ),
                        )

                tier.totalQuantity =
                    input.totalQuantity

                tier.minimumPurchase =
                    input.minimumPurchase

                tier.maximumPurchase =
                    input.maximumPurchase

                tier.salesStartAt =
                    input.salesStartAt

                tier.salesEndAt =
                    input.salesEndAt

                tier.displayOrder =
                    input.displayOrder

                tier.version += 1

                tier.status =
                    event.status ===
                        "published"
                        ? tier.totalQuantity <=
                            tier.soldQuantity +
                            tier.reservedQuantity
                            ? "sold_out"
                            : "active"
                        : event.status ===
                            "paused"
                            ? "paused"
                            : "draft"

                let pricingScheduleId:
                    | string
                    | null = null

                if (
                    generatedSchedule
                ) {
                    const nextDropAt =
                        calculateNextDropAt({
                            from:
                                generatedSchedule
                                    .startAt,

                            intervalMinutes:
                                generatedSchedule
                                    .intervalMinutes,

                            endAt:
                                generatedSchedule
                                    .endAt,
                        })

                    let schedule =
                        await PriceDropSchedule.findOne({
                            ticketTierId:
                                tier._id,
                        }).session(
                            databaseSession,
                        )

                    if (!schedule) {
                        schedule =
                            new PriceDropSchedule({
                                eventId:
                                    event._id,

                                ticketTierId:
                                    tier._id,

                                promoterId:
                                    event.promoterId,
                            })
                    }

                    schedule.status =
                        event.status ===
                            "published"
                            ? "active"
                            : event.status ===
                                "paused"
                                ? "paused"
                                : "draft"

                    schedule.strategy =
                        generatedSchedule
                            .strategy

                    schedule.trigger =
                        generatedSchedule
                            .trigger

                    schedule.dropType =
                        generatedSchedule
                            .dropType

                    schedule.dropValue =
                        generatedSchedule
                            .dropValue

                    schedule.intervalMinutes =
                        generatedSchedule
                            .intervalMinutes

                    schedule.inventoryStep =
                        undefined

                    schedule.startAt =
                        generatedSchedule
                            .startAt

                    schedule.endAt =
                        generatedSchedule
                            .endAt

                    schedule.nextDropAt =
                        nextDropAt ??
                        undefined

                    schedule.lastDropAt =
                        undefined

                    schedule.lastInventoryThreshold =
                        undefined

                    schedule.totalDropsApplied =
                        0

                    schedule.maximumDrops =
                        generatedSchedule
                            .maximumDrops

                    schedule.history.splice(
                        0,
                        schedule.history.length,
                    )

                    await schedule.save({
                        session:
                            databaseSession,
                    })

                    tier.pricingScheduleId =
                        schedule._id

                    pricingScheduleId =
                        schedule._id.toString()
                } else {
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

                    tier.pricingScheduleId =
                        null
                }

                await tier.save({
                    session:
                        databaseSession,
                })

                if (
                    !currencyChanged &&
                    event.status !== "draft" &&
                    event.status !== "rejected"
                ) {
                    priceEdit.before =
                        previousPrice
                    priceEdit.after =
                        tier.currentPrice
                }

                updatedTier = {
                    id:
                        tier._id.toString(),

                    pricingScheduleId,
                    platformCommissionRateBps:
                        tier
                            .platformCommissionRateBps,
                }
            },
        )

        if (!updatedTier) {
            return apiError(
                "ticket_tier_update_failed",
                500,
            )
        }

        // Lowered by hand: buyers who paid more get credit, just like a
        // scheduled drop. A failure here never undoes the edit.
        if (
            priceEdit.before !== null &&
            priceEdit.after !== null &&
            priceEdit.after < priceEdit.before
        ) {
            await grantPriceDropCredits({
                ticketTierId:
                    updatedTier.id,
                newPrice:
                    priceEdit.after,
            }).catch((error) => {
                console.error(
                    "Price-drop credit after a price edit failed:",
                    error,
                )
            })
        }

        return apiSuccess({
            ticketTier:
                updatedTier,
        })
    } catch (error) {
        const errorCode =
            error instanceof Error
                ? error.message
                : "ticket_tier_update_failed"

        if (
            errorCode ===
            "quantity_below_committed" ||
            errorCode ===
            "ticket_tier_not_found"
        ) {
            return apiError(
                errorCode,
                409,
            )
        }

        console.error(
            "Ticket tier update error:",
            error,
        )

        return apiError(
            "ticket_tier_update_failed",
            500,
        )
    } finally {
        await databaseSession.endSession()
    }
}

