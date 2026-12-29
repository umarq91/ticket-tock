import { localeSchema } from "@/lib/validation/locale"
import {
    Types,
} from "mongoose"

import {
    NextResponse,
} from "next/server"

import {
    z,
} from "zod"

import {
    dbConnect,
} from "@/lib/dbConnect"

import {
    mobileCorsHeaders,
    mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
    requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import Event from "@/models/Event"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import TicketTier from "@/models/TicketTier"
import User from "@/models/User"

export const runtime =
    "nodejs"

interface RouteProps {
    params: Promise<{
        eventId: string
    }>
}

const querySchema =
    z.object({
        locale:
            localeSchema
                .default("es-MX"),
    })

function jsonResponse(
    body: unknown,
    status = 200,
) {
    return NextResponse.json(
        body,
        {
            status,
            headers:
                mobileCorsHeaders,
        },
    )
}

function selectContent<T>(
    content: {
        es?: T | null
        en?: T | null
        pt?: T | null
    } | null | undefined,

    locale:
        | "en"
        | "es-MX"
        | "pt-BR",
): T | null {
    if (locale === "pt-BR") {
        return (
            content?.pt ??
            content?.es ??
            content?.en ??
            null
        )
    }

    if (locale === "en") {
        return (
            content?.en ??
            content?.es ??
            content?.pt ??
            null
        )
    }

    return (
        content?.es ??
        content?.en ??
        content?.pt ??
        null
    )
}

export function OPTIONS() {
    return mobileOptionsResponse()
}

export async function GET(
    request: Request,
    {
        params,
    }: RouteProps,
) {
    const mobileUser =
        await requireMobileUser(
            request,
        )

    if (!mobileUser) {
        return jsonResponse(
            {
                success: false,
                error:
                    "authentication_required",
            },
            401,
        )
    }

    if (
        mobileUser.role !==
        "admin"
    ) {
        return jsonResponse(
            {
                success: false,
                error:
                    "access_denied",
            },
            403,
        )
    }

    const {
        eventId,
    } = await params

    if (
        !Types.ObjectId.isValid(
            eventId,
        )
    ) {
        return jsonResponse(
            {
                success: false,
                error:
                    "invalid_event_id",
            },
            400,
        )
    }

    const url =
        new URL(
            request.url,
        )

    const validation =
        querySchema.safeParse({
            locale:
                url.searchParams.get(
                    "locale",
                ) ?? undefined,
        })

    if (!validation.success) {
        return jsonResponse(
            {
                success: false,
                error:
                    "validation_failed",
            },
            422,
        )
    }

    const {
        locale,
    } = validation.data

    try {
        await dbConnect()

        const event =
            await Event.findOne({
                _id:
                    new Types.ObjectId(
                        eventId,
                    ),

                status:
                    "pending_review",
            }).lean()

        if (!event) {
            return jsonResponse(
                {
                    success: false,
                    error:
                        "event_not_found",
                },
                404,
            )
        }

        const [
            tiers,
            schedules,
            promoter,
        ] = await Promise.all([
            TicketTier.find({
                eventId:
                    event._id,
            })
                .sort({
                    displayOrder: 1,
                    createdAt: 1,
                })
                .lean(),

            PriceDropSchedule.find({
                eventId:
                    event._id,
            })
                .sort({
                    startAt: 1,
                })
                .lean(),

            User.findById(
                event.promoterId,
            )
                .select(
                    [
                        "name",
                        "email",
                        "promoterStatus",
                        "accountStatus",
                        "emailVerified",
                    ].join(" "),
                )
                .lean(),
        ])

        const content =
            selectContent(
                event.content,
                locale,
            )

        if (!content) {
            return jsonResponse(
                {
                    success: false,
                    error:
                        "event_content_not_found",
                },
                404,
            )
        }

        const scheduleMap =
            new Map(
                schedules.map(
                    (schedule) => [
                        schedule.ticketTierId
                            .toString(),

                        schedule,
                    ],
                ),
            )

        const galleryImages =
            [
                ...(
                    event.galleryImages ??
                    []
                ),
            ].sort(
                (
                    first,
                    second,
                ) =>
                    first.displayOrder -
                    second.displayOrder,
            )

        return jsonResponse({
            success: true,

            event: {
                id:
                    event._id
                        .toString(),

                promoterId:
                    event.promoterId
                        .toString(),

                status:
                    event.status,

                category:
                    event.category,

                sourceLocale:
                    event.sourceLocale,

                title:
                    content.title,

                shortDescription:
                    content.shortDescription ??
                    null,

                description:
                    content.description,

                coverImage:
                    event.coverImage
                        ?.url
                        ? {
                            url:
                                event.coverImage
                                    .url,

                            alt:
                                event.coverImage
                                    .alt ??
                                content.title,
                        }
                        : null,

                galleryImages:
                    galleryImages.map(
                        (image) => ({
                            key:
                                image.key,

                            url:
                                image.url,

                            alt:
                                image.alt ??
                                content.title,

                            displayOrder:
                                image.displayOrder,
                        }),
                    ),

                startsAt:
                    event.startsAt
                        .toISOString(),

                endsAt:
                    event.endsAt
                        ? event.endsAt
                            .toISOString()
                        : null,

                doorsOpenAt:
                    event.doorsOpenAt
                        ? event.doorsOpenAt
                            .toISOString()
                        : null,

                timezone:
                    event.timezone,

                minimumAge:
                    event.minimumAge ??
                    null,

                submittedAt:
                    event.submittedAt
                        ? event.submittedAt
                            .toISOString()
                        : null,

                location: {
                    venueName:
                        event.location
                            .venueName,

                    addressLine1:
                        event.location
                            .addressLine1,

                    addressLine2:
                        event.location
                            .addressLine2 ??
                        null,

                    city:
                        event.location
                            .city,

                    region:
                        event.location
                            .region ??
                        null,

                    postalCode:
                        event.location
                            .postalCode ??
                        null,

                    country:
                        event.location
                            .country,

                    countryCode:
                        event.location
                            .countryCode ??
                        null,

                    latitude:
                        event.location
                            .geo
                            .coordinates[1],

                    longitude:
                        event.location
                            .geo
                            .coordinates[0],
                },

                promoter:
                    promoter
                        ? {
                            id:
                                promoter._id
                                    .toString(),

                            name:
                                promoter.name,

                            email:
                                promoter.email,

                            promoterStatus:
                                promoter
                                    .promoterStatus,

                            accountStatus:
                                promoter
                                    .accountStatus,

                            emailVerified:
                                promoter.emailVerified
                                    ? new Date(
                                        promoter
                                            .emailVerified,
                                    )
                                        .toISOString()
                                    : null,
                        }
                        : null,

                ticketTiers:
                    tiers.map(
                        (tier) => {
                            const tierContent =
                                selectContent(
                                    tier.content,
                                    locale,
                                )

                            const schedule =
                                scheduleMap.get(
                                    tier._id
                                        .toString(),
                                )

                            return {
                                id:
                                    tier._id
                                        .toString(),

                                name:
                                    tierContent
                                        ?.name ??
                                    "Unnamed tier",

                                description:
                                    tierContent
                                        ?.description ??
                                    null,

                                currency:
                                    tier.currency,

                                originalPriceMinor:
                                    tier.originalPrice,

                                currentPriceMinor:
                                    tier.currentPrice,

                                minimumPriceMinor:
                                    tier.minimumPrice,

                                totalQuantity:
                                    tier.totalQuantity,

                                soldQuantity:
                                    tier.soldQuantity,

                                reservedQuantity:
                                    tier.reservedQuantity,

                                availableQuantity:
                                    Math.max(
                                        0,
                                        tier.totalQuantity -
                                        tier.soldQuantity -
                                        tier.reservedQuantity,
                                    ),

                                minimumPurchase:
                                    tier.minimumPurchase,

                                maximumPurchase:
                                    tier.maximumPurchase,

                                salesStart:
                                    tier.salesStartAt
                                        ? tier.salesStartAt
                                            .toISOString()
                                        : null,

                                salesEnd:
                                    tier.salesEndAt
                                        ? tier.salesEndAt
                                            .toISOString()
                                        : null,

                                status:
                                    tier.status,

                                pricingSchedule:
                                    schedule
                                        ? {
                                            id:
                                                schedule._id
                                                    .toString(),

                                            trigger:
                                                schedule.trigger,

                                            dropType:
                                                schedule.dropType,

                                            dropValue:
                                                schedule.dropValue,

                                            startAt:
                                                schedule.startAt
                                                    .toISOString(),

                                            endAt:
                                                schedule.endAt
                                                    .toISOString(),

                                            intervalMinutes:
                                                schedule
                                                    .intervalMinutes ??
                                                null,

                                            lastInventoryThreshold:
                                                schedule
                                                    .lastInventoryThreshold ??
                                                null,

                                            status:
                                                schedule.status,
                                        }
                                        : null,
                            }
                        },
                    ),
            },
        })
    } catch (error) {
        console.error(
            "Mobile admin event review loading failed:",
            error,
        )

        return jsonResponse(
            {
                success: false,
                error:
                    "event_review_loading_failed",
            },
            500,
        )
    }
}