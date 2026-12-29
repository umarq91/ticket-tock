import {
  resolveTicketsRemainingDisplay,
} from "@/lib/events/ticketsRemaining"
import {
  salesStillOpenFilter,
} from "@/lib/events/salesWindow"
import {
  absoluteEventCoverUrl,
} from "@/lib/events/defaultCover"
import {
    Types,
    type PipelineStage,
} from "mongoose"

import {
    dbConnect,
} from "@/lib/dbConnect"
import Event, {
    type EventCategory as DatabaseEventCategory,
} from "@/models/Event"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import TicketTier from "@/models/TicketTier"
import {
    toMajorUnits,
} from "@/lib/pricing/currencyUnits"
import type {
    EventCategory,
    TicketTockEvent,
} from "@/types/event"

interface GetPublicDirectoryEventsParams {
    locale: string

    page?: number
    pageSize?: number

    query?: string | null

    category?:
    | EventCategory
    | null

    latitude?:
    | number
    | null

    longitude?:
    | number
    | null

    countryCode?:
    | string
    | null
}

export interface PublicDirectoryEventsResult {
    events: TicketTockEvent[]

    page: number
    pageSize: number

    totalResults: number
    totalPages: number
}

const CATEGORY_MAP: Record<
    DatabaseEventCategory,
    TicketTockEvent["category"]
> = {
    sports: "Sports",
    concerts: "Concerts",
    nightlife: "Nightlife",
    theater: "Theater",
    festivals: "Festivals",
    comedy: "Comedy",
    family: "Family",
    other: "Other",
}

const DATABASE_CATEGORY_MAP: Partial<
    Record<
        EventCategory,
        DatabaseEventCategory
    >
> = {
    Sports: "sports",
    Concerts: "concerts",
    Nightlife: "nightlife",
    Theater: "theater",
    Festivals: "festivals",
    Comedy: "comedy",
    Family: "family",
    Other: "other",
}

interface LocalizedContent {
    es?: {
        title: string
    }

    en?: {
        title: string
    }

    pt?: {
        title: string
    }
}

interface LocalizedTierContent {
    es?: {
        name: string
    }

    en?: {
        name: string
    }

    pt?: {
        name: string
    }
}

interface DirectoryTier {
    _id: Types.ObjectId

    content:
    LocalizedTierContent

    currency: string

    originalPrice: number
    currentPrice: number

    totalQuantity: number
    soldQuantity: number
    reservedQuantity: number
    availableQuantity: number

    salesStartAt:
    | Date
    | null

    salesEndAt:
    | Date
    | null
}

interface DirectoryEvent {
    _id: Types.ObjectId

    ticketsRemainingDisplay?:
    | "hidden"
    | "shown"
    | "low"
    | null

    slug: string

    content:
    LocalizedContent

    category:
    DatabaseEventCategory

    featured: boolean

    coverImage?:
    | {
        url?: string
    }
    | null

    startsAt: Date
    timezone: string

    location: {
        venueName: string
        city: string
        country: string

        geo: {
            coordinates: [
                number,
                number,
            ]
        }
    }

    salesStartAt:
    | Date
    | null

    salesEndAt:
    | Date
    | null

    distanceMeters?:
    number

    tier:
    DirectoryTier

    // Every ticket type with tickets left, cheapest first.
    directoryTiers:
    DirectoryTier[]
}

interface DirectoryFacetResult {
    metadata: {
        total: number
    }[]

    events:
    DirectoryEvent[]
}

function escapeRegExp(
    value: string,
) {
    return value.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&",
    )
}

function resolveEventContent(
    content: LocalizedContent,
    locale: string,
) {
    if (
        locale === "pt-BR"
    ) {
        return (
            content.pt ??
            content.es ??
            content.en
        )
    }

    if (
        locale === "en"
    ) {
        return (
            content.en ??
            content.es ??
            content.pt
        )
    }

    return (
        content.es ??
        content.en ??
        content.pt
    )
}

function resolveTierContent(
    content: LocalizedTierContent,
    locale: string,
) {
    if (
        locale === "pt-BR"
    ) {
        return (
            content.pt ??
            content.es ??
            content.en
        )
    }

    if (
        locale === "en"
    ) {
        return (
            content.en ??
            content.es ??
            content.pt
        )
    }

    return (
        content.es ??
        content.en ??
        content.pt
    )
}

function formatDistance(
    distanceMeters:
        | number
        | undefined,

    countryCode:
        | string
        | null
        | undefined,

    locale: string,
) {
    if (
        !Number.isFinite(
            distanceMeters,
        )
    ) {
        return null
    }

    const distanceKm =
        (distanceMeters ?? 0) /
        1000

    const useMiles =
        countryCode === "GB" ||
        countryCode === "US"

    const distance =
        useMiles
            ? distanceKm * 0.621371
            : distanceKm

    const rounded =
        distance < 10
            ? Math.round(
                distance * 10,
            ) / 10
            : Math.round(
                distance,
            )

    return `${new Intl.NumberFormat(
        locale,
    ).format(rounded)} ${useMiles
        ? "mi"
        : "km"
        }`
}

export async function getPublicDirectoryEvents({
    locale,

    page = 1,
    pageSize = 12,

    query = null,
    category = null,

    latitude = null,
    longitude = null,

    countryCode = null,
}: GetPublicDirectoryEventsParams): Promise<
    PublicDirectoryEventsResult
> {
    await dbConnect()

    const safePage =
        Number.isInteger(page) &&
            page > 0
            ? page
            : 1

    const safePageSize =
        Math.min(
            48,

            Math.max(
                1,
                Number.isInteger(
                    pageSize,
                )
                    ? pageSize
                    : 12,
            ),
        )

    const skip =
        (
            safePage -
            1
        ) *
        safePageSize

    const now =
        new Date()

    const match: Record<
        string,
        unknown
    > = {
        status:
            "published",

        visibility:
            "public",

        // Upcoming, or started with sales still open (Cantina item 2).
        // Inside $and: the search below sets its own $or.
        $and: [
            salesStillOpenFilter(
                now,
            ),
        ],
    }

    const databaseCategory =
        category &&
            category !== "All"
            ? DATABASE_CATEGORY_MAP[
            category
            ]
            : null

    if (databaseCategory) {
        match.category =
            databaseCategory
    }

    const normalizedQuery =
        query
            ?.trim()
            .slice(
                0,
                100,
            )

    if (normalizedQuery) {
        const searchExpression =
            new RegExp(
                escapeRegExp(
                    normalizedQuery,
                ),
                "i",
            )

        match.$or = [
            {
                "content.es.title":
                    searchExpression,
            },

            {
                "content.en.title":
                    searchExpression,
            },

            {
                "content.pt.title":
                    searchExpression,
            },

            {
                "location.venueName":
                    searchExpression,
            },

            {
                "location.city":
                    searchExpression,
            },

            {
                "location.region":
                    searchExpression,
            },

            {
                "location.country":
                    searchExpression,
            },
        ]
    }

    const hasLocation =
        Number.isFinite(
            latitude,
        ) &&
        Number.isFinite(
            longitude,
        )

    const pipeline:
        PipelineStage[] = []

    if (hasLocation) {
        pipeline.push({
            $geoNear: {
                near: {
                    type:
                        "Point",

                    coordinates: [
                        longitude as number,
                        latitude as number,
                    ],
                },

                distanceField:
                    "distanceMeters",

                spherical:
                    true,

                query:
                    match,
            },
        })
    } else {
        pipeline.push(
            {
                $match:
                    match,
            },

            {
                $sort: {
                    featured: -1,
                    startsAt: 1,
                    _id: 1,
                },
            },
        )
    }

    pipeline.push(
        {
            $lookup: {
                from:
                    TicketTier.collection
                        .name,

                let: {
                    eventId:
                        "$_id",
                },

                pipeline: [
                    {
                        $match: {
                            status:
                                "active",

                            $expr: {
                                $eq: [
                                    "$eventId",
                                    "$$eventId",
                                ],
                            },
                        },
                    },

                    {
                        $addFields: {
                            availableQuantity: {
                                $max: [
                                    0,

                                    {
                                        $subtract: [
                                            "$totalQuantity",

                                            {
                                                $add: [
                                                    "$soldQuantity",
                                                    "$reservedQuantity",
                                                ],
                                            },
                                        ],
                                    },
                                ],
                            },
                        },
                    },

                    {
                        $match: {
                            availableQuantity: {
                                $gt:
                                    0,
                            },
                        },
                    },

                    {
                        $sort: {
                            currentPrice: 1,
                            displayOrder: 1,
                            _id: 1,
                        },
                    },

                ],

                as:
                    "directoryTiers",
            },
        },

        {
            $match: {
                "directoryTiers.0": {
                    $exists:
                        true,
                },
            },
        },

        {
            $set: {
                tier: {
                    $arrayElemAt: [
                        "$directoryTiers",
                        0,
                    ],
                },
            },
        },

        {
            $facet: {
                metadata: [
                    {
                        $count:
                            "total",
                    },
                ],

                events: [
                    {
                        $skip:
                            skip,
                    },

                    {
                        $limit:
                            safePageSize,
                    },
                ],
            },
        },
    )

    const [
        facet,
    ] =
        await Event.aggregate<DirectoryFacetResult>(
            pipeline,
        )

    const directoryEvents =
        facet?.events ?? []

    const totalResults =
        facet?.metadata?.[0]
            ?.total ?? 0

    const tierIds =
        directoryEvents.map(
            (event) =>
                event.tier._id,
        )

    const schedules =
        tierIds.length > 0
            ? await PriceDropSchedule.find({
                ticketTierId: {
                    $in:
                        tierIds,
                },

                status: {
                    $in: [
                        "active",
                        "completed",
                    ],
                },
            })

                .select("ticketTierId status startAt lastDropAt nextDropAt")

                .lean()
            : []

    const scheduleMap =
        new Map(
            schedules.map(
                (schedule) => [
                    schedule
                        .ticketTierId
                        .toString(),

                    schedule,
                ],
            ),
        )

    const events =
        directoryEvents.flatMap(
            (event) => {
                const content =
                    resolveEventContent(
                        event.content,
                        locale,
                    )

                const tierContent =
                    resolveTierContent(
                        event.tier
                            .content,
                        locale,
                    )

                if (
                    !content ||
                    !tierContent
                ) {
                    return []
                }

                const tier =
                    event.tier

                const originalPrice =
                    tier.originalPrice

                const currentPrice =
                    tier.currentPrice

                const discountPercentage =
                    originalPrice > 0
                        ? Math.max(
                            0,

                            Math.round(
                                (
                                    (
                                        originalPrice -
                                        currentPrice
                                    ) /
                                    originalPrice
                                ) *
                                100,
                            ),
                        )
                        : 0

                const salesStartAt =
                    tier.salesStartAt ??
                    event.salesStartAt

                const salesEndAt =
                    tier.salesEndAt ??
                    event.salesEndAt

                const salesStatus:
                    TicketTockEvent["salesStatus"] =
                    salesStartAt &&
                        salesStartAt >
                        now
                        ? "coming_soon"
                        : salesEndAt &&
                            salesEndAt <=
                            now
                            ? "sales_ended"
                            : "on_sale"

                const schedule =
                    scheduleMap.get(
                        String(
                            tier._id,
                        ),
                    )

                const pricingStatus:
                    TicketTockEvent["pricingStatus"] =
                    schedule?.status ===
                        "active"
                        ? "scheduled"
                        : schedule
                            ?.status ===
                            "completed"
                            ? "final_price"
                            : "fixed"

                const dateLabel =
                    new Intl.DateTimeFormat(
                        locale,
                        {
                            dateStyle:
                                "medium",

                            timeStyle:
                                "short",

                            timeZone:
                                event.timezone,
                        },
                    ).format(
                        event.startsAt,
                    )

                // Every ticket type, listed on the card when there are
                // several (cheapest first, as the lookup sorts them).
                const ticketOptions =
                    event.directoryTiers.length > 1
                        ? event.directoryTiers.flatMap(
                            (option) => {
                                const optionContent =
                                    resolveTierContent(
                                        option.content,
                                        locale,
                                    )

                                if (!optionContent) {
                                    return []
                                }

                                const optionStart =
                                    option.salesStartAt ??
                                    event.salesStartAt

                                const optionEnd =
                                    option.salesEndAt ??
                                    event.salesEndAt

                                return [
                                    {
                                        id:
                                            String(
                                                option._id,
                                            ),

                                        name:
                                            optionContent.name,

                                        currentPrice:
                                            toMajorUnits(
                                                option.currentPrice,
                                                option.currency,
                                            ),

                                        originalPrice:
                                            toMajorUnits(
                                                option.originalPrice,
                                                option.currency,
                                            ),

                                        salesStatus:
                                            (optionStart &&
                                                optionStart >
                                                now
                                                ? "coming_soon"
                                                : optionEnd &&
                                                    optionEnd <=
                                                    now
                                                    ? "sales_ended"
                                                    : "on_sale") as TicketTockEvent["salesStatus"],
                                    },
                                ]
                            },
                        )
                        : []

                return [
                    {
                        ...(ticketOptions.length > 1
                            ? {
                                ticketOptions,
                            }
                            : {}),

                        id:
                            String(
                                tier._id,
                            ),

                        ticketTierId:
                            String(
                                tier._id,
                            ),

                        ticketName:
                            tierContent.name,

                        slug:
                            event.slug,

                        title:
                            content.title,

                        category:
                            CATEGORY_MAP[
                            event.category
                            ],

                        image:
                            absoluteEventCoverUrl(
                                event,
                            ),

                        venue:
                            event.location
                                .venueName,

                        location: [
                            event.location
                                .city,

                            event.location
                                .country,
                        ]
                            .filter(Boolean)
                            .join(", "),

                        latitude:
                            event.location
                                .geo
                                .coordinates[1] ??
                            null,

                        longitude:
                            event.location
                                .geo
                                .coordinates[0] ??
                            null,

                        distanceLabel:
                            formatDistance(
                                event.distanceMeters,
                                countryCode,
                                locale,
                            ),

                        dateLabel,

                        startsAt:
                            event.startsAt
                                .toISOString(),

                        originalPrice:
                            toMajorUnits(
                                originalPrice,
                                tier.currency,
                            ),

                        currentPrice:
                            toMajorUnits(
                                currentPrice,
                                tier.currency,
                            ),

                        currency:
                            tier.currency as
                            TicketTockEvent["currency"],

                        salesStatus,

                        salesStartAt:
                            salesStartAt
                                ?.toISOString() ??
                            null,

                        pricingStatus,

                        discountPercentage,



                        // Zero when the promoter hides counts (Cantina
                        // item 5), so cards show no "remaining" line.
                        ...(resolveTicketsRemainingDisplay(
                            event,
                        ) === "shown"
                            ? {
                                discountedTicketsRemaining:
                                    tier.availableQuantity,

                                totalTicketsQuantity:
                                    tier.totalQuantity,
                            }
                            : {
                                discountedTicketsRemaining: 0,

                                totalTicketsQuantity: 0,
                            }),

                        lastPriceChangeAt:
                            (
                                schedule?.lastDropAt ??
                                schedule?.startAt
                            )?.toISOString() ?? null,

                        nextPriceDropAt:
                            schedule
                                ?.nextDropAt
                                ?.toISOString() ??
                            null,


                        featured:
                            event.featured,
                    },
                ]
            },
        )

    const totalPages =
        Math.max(
            1,

            Math.ceil(
                totalResults /
                safePageSize,
            ),
        )

    return {
        events,

        page:
            Math.min(
                safePage,
                totalPages,
            ),

        pageSize:
            safePageSize,

        totalResults,
        totalPages,
    }
}