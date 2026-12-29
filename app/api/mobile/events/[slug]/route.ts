import { PRICE_DROP_GUARANTEE_ENABLED } from "@/lib/features"
import { BUY_NOW_SCHEDULE_FIELDS, getBuyNowSignals } from "@/lib/events/buyNowSignals"
import {
  publicAvailability,
  resolveTicketsRemainingDisplay,
} from "@/lib/events/ticketsRemaining"
import {
  eventSalesCloseAt,
  salesStillOpenFilter,
} from "@/lib/events/salesWindow"
import {
  absoluteEventCoverUrl,
} from "@/lib/events/defaultCover"
import {
    getStageStates,
} from "@/lib/events/ticketStages"
import {
    NextResponse,
} from "next/server"

import {
    mobileCorsHeaders,
    mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
    dbConnect,
} from "@/lib/dbConnect"

import {
    getPlatformFeeDefaults,
} from "@/lib/commerce/getPlatformFeeDefaults"

import {
    toMajorUnits,
} from "@/lib/pricing/currencyUnits"

import {
    getTockTradeResaleSummary,
} from "@/lib/commerce/tockTradeFeed"

import Event from "@/models/Event"

import PriceDropSchedule from "@/models/PriceDropSchedule"
import TicketTier from "@/models/TicketTier"

import User from "@/models/User"

export const runtime =
    "nodejs"

const CATEGORY_MAP = {
    sports: "Sports",
    concerts: "Concerts",
    nightlife: "Nightlife",
    theater: "Theater",
    festivals: "Festivals",
    comedy: "Comedy",
    family: "Family",
    other: "Other",
} as const

type SupportedLocale =
    | "en"
    | "es-MX"
    | "pt-BR"

function parseLocale(
    locale:
        string | null,
):
    SupportedLocale {
    if (
        locale === "en" ||
        locale === "pt-BR"
    ) {
        return locale
    }

    return "es-MX"
}

function resolveContent<
    T extends {
        es?: unknown
        en?: unknown
        pt?: unknown
    },
>(
    content:
        | T
        | null
        | undefined,

    locale:
        SupportedLocale,
) {
    if (!content) {
        return undefined
    }

    if (
        locale ===
        "pt-BR"
    ) {
        return (
            content.pt ??
            content.es ??
            content.en
        )
    }

    if (
        locale ===
        "en"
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

export function OPTIONS() {
    return mobileOptionsResponse()
}

export async function GET(
    request: Request,

    context: {
        params: Promise<{
            slug: string
        }>
    },
) {
    try {
        const {
            slug,
        } =
            await context.params

        const url =
            new URL(
                request.url,
            )

        const locale =
            parseLocale(
                url.searchParams.get(
                    "locale",
                ),
            )

        await dbConnect()

        const now =
            new Date()

        const event =
            await Event.findOne({
                slug,

                status:
                    "published",

                visibility: {
                    $in: [
                        "public",
                        "unlisted",
                    ],
                },

                // Upcoming, or started with sales still open (Cantina
                // item 2).
                ...salesStillOpenFilter(
                    now,
                ),
            }).lean()

        if (!event) {
            return NextResponse.json(
                {
                    ok: false,

                    error:
                        "event_not_found",
                },
                {
                    status: 404,

                    headers:
                        mobileCorsHeaders,
                },
            )
        }

        const content =
            resolveContent(
                event.content,
                locale,
            ) as
            | {
                title:
                string

                shortDescription?:
                string

                description:
                string
            }
            | undefined

        if (!content) {
            return NextResponse.json(
                {
                    ok: false,

                    error:
                        "event_not_found",
                },
                {
                    status: 404,

                    headers:
                        mobileCorsHeaders,
                },
            )
        }

        const [
            tiers,
            promoter,
            feeDefaults,
        ] =
            await Promise.all([
                TicketTier.find({
                    eventId:
                        event._id,

                    status:
                        "active",

                    $expr: {
                        $gt: [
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

                            0,
                        ],
                    },
                })
                    .sort({
                        displayOrder:
                            1,

                        currentPrice:
                            1,
                    })
                    .lean(),

                User.findById(
                    event.promoterId,
                )
                    .select(
                        "customerServiceFeeRateBps",
                    )
                    .lean(),

                getPlatformFeeDefaults(),
            ])

        if (!promoter) {
            return NextResponse.json(
                {
                    ok: false,

                    error:
                        "event_not_found",
                },
                {
                    status: 404,

                    headers:
                        mobileCorsHeaders,
                },
            )
        }

        const customerServiceFeeRateBps =
            promoter
                .customerServiceFeeRateBps ??
            feeDefaults
                .customerServiceFeeRateBps

        // Live price drops, for the "next drop in …" countdown in the app.
        const activeSchedules =
            await PriceDropSchedule.find({
                ticketTierId: {
                    $in: tiers.map(
                        tier => tier._id,
                    ),
                },
                status: "active",
            })
                .select(
                    BUY_NOW_SCHEDULE_FIELDS,
                )
                .lean()

        // When each tier's current wait began, for Tock's ring in the app.
        const lastChangeByTier =
            new Map(
                activeSchedules.map(
                    schedule => [
                        schedule.ticketTierId.toString(),
                        schedule.lastDropAt ??
                            schedule.startAt ??
                            null,
                    ],
                ),
            )

        // Drops left and sales since the last drop, for the "buy now" lines.
        const buyNowSignals =
            await getBuyNowSignals({
                tiers,
                schedules:
                    activeSchedules,
                showCounts:
                    resolveTicketsRemainingDisplay(
                        event,
                    ) === "shown",
            })

        const nextDropByTier =
            new Map(
                activeSchedules.map(
                    schedule => [
                        schedule.ticketTierId.toString(),
                        schedule.nextDropAt ?? null,
                    ],
                ),
            )

        // Rising stages: only the stage on sale now, with the next price.
        const stageStates =
            getStageStates(
                tiers,
                event.ticketStages === true,
                now,
            )

        const serializedTiers =
            tiers.flatMap(
                tier => {
                    const stage =
                        stageStates.get(
                            tier._id.toString(),
                        )

                    if (stage?.locked) {
                        return []
                    }

                    const tierContent =
                        resolveContent(
                            tier.content,
                            locale,
                        ) as
                        | {
                            name:
                            string

                            description?:
                            string
                        }
                        | undefined

                    if (!tierContent) {
                        return []
                    }

                    const salesStartAt =
                        tier.salesStartAt ??
                        event.salesStartAt

                    const salesEndAt =
                        tier.salesEndAt ??
                        event.salesEndAt

                    const salesStatus =
                        salesStartAt &&
                            salesStartAt >
                            now
                            ? "coming_soon"
                            : salesEndAt &&
                                salesEndAt <=
                                now
                                ? "sales_ended"
                                : "on_sale"

                    const currency =
                        tier.currency as
                        | "CLP"
                        | "USD"
                        | "EUR"
                        | "GBP"

                    return [
                        {
                            id:
                                tier._id.toString(),

                            name:
                                tierContent.name,

                            description:
                                tierContent.description ??
                                "",

                            currency,

                            originalPrice:
                                toMajorUnits(
                                    tier.originalPrice,

                                    currency,
                                ),

                            currentPrice:
                                toMajorUnits(
                                    tier.currentPrice,

                                    currency,
                                ),

                            // Counts left only when the promoter shows
                            // them (Cantina item 5): availableQuantity,
                            // remainingQuantity and fewLeft.
                            ...publicAvailability({
                                event,
                                availableQuantity:
                                    tier.totalQuantity -
                                    tier.soldQuantity -
                                    tier.reservedQuantity,
                                maximumPurchase:
                                    Math.min(
                                        tier.maximumPurchase,
                                        8,
                                    ),
                            }),

                            minimumPurchase:
                                tier.minimumPurchase,

                            maximumPurchase:
                                Math.min(
                                    tier.maximumPurchase,

                                    8,
                                ),

                            salesStatus,

                            salesStartAt:
                                salesStartAt
                                    ?.toISOString() ??
                                null,

                            stageMode:
                                event.ticketStages === true,

                            stageNextPrice:
                                stage?.next
                                    ? toMajorUnits(
                                        stage.next.price,
                                        currency,
                                    )
                                    : null,

                            // For the rising-stages sold bar; left out
                            // when counts are hidden.
                            ...(resolveTicketsRemainingDisplay(
                                event,
                            ) === "shown"
                                ? {
                                    totalQuantity:
                                        tier.totalQuantity,

                                    soldQuantity:
                                        tier.soldQuantity,
                                }
                                : {}),

                            floorPrice:
                                toMajorUnits(
                                    tier.minimumPrice,

                                    currency,
                                ),

                            // Rising-stages events don't drop prices.
                            nextPriceDropAt:
                                event.ticketStages === true
                                    ? null
                                    : nextDropByTier
                                    .get(
                                        tier._id.toString(),
                                    )
                                    ?.toISOString() ??
                                null,

                            lastPriceChangeAt:
                                event.ticketStages === true
                                    ? null
                                    : lastChangeByTier
                                    .get(
                                        tier._id.toString(),
                                    )
                                    ?.toISOString() ??
                                null,

                            dropsLeft:
                                event.ticketStages === true
                                    ? null
                                    : buyNowSignals.get(
                                        tier._id.toString(),
                                    )?.dropsLeft ?? null,

                            // Where the price ends after the drops left: the lowest it can really
                            // go (the floor, or above it when the schedule ends first).
                            lowestPrice: (() => {
                              const lowest =
                                buyNowSignals.get(
                                  tier._id.toString(),
                                )?.lowestPrice

                              return event.ticketStages === true ||
                                typeof lowest !== "number"
                                ? null
                                : toMajorUnits(
                                  lowest,
                                  currency,
                                )
                            })(),

                            soldSinceLastDrop:
                                event.ticketStages === true
                                    ? null
                                    : buyNowSignals.get(
                                        tier._id.toString(),
                                    )?.soldSinceLastDrop ?? null,
                        },
                    ]
                },
            )

        const gallery =
            [
                ...(
                    event.galleryImages ??
                    []
                ),
            ]
                .sort(
                    (
                        first,
                        second,
                    ) =>
                        first.displayOrder -
                        second.displayOrder,
                )
                .map(
                    image => ({
                        key:
                            image.key,

                        url:
                            image.url,

                        alt:
                            image.alt ??
                            content.title,
                    }),
                )

        const coordinates =
            event.location
                .geo
                ?.coordinates

        // A failure here must not break the event page in the app.
        const resaleSummary =
            await getTockTradeResaleSummary(
                event._id.toString(),
                now,
            ).catch(
                (error: unknown) => {
                    console.error(
                        "Mobile event resale summary failed:",
                        error,
                    )

                    return null
                },
            )

        return NextResponse.json(
            {
                ok: true,

                data: {
                    event: {
                        // Buy now, and if the price drops the difference
                        // goes to your TockCredit (lib/features.ts).
                        priceDropGuarantee:
                            PRICE_DROP_GUARANTEE_ENABLED,

                        id:
                            event._id.toString(),

                        slug:
                            event.slug,

                        title:
                            content.title,

                        shortDescription:
                            content.shortDescription ??
                            null,

                        description:
                            content.description,

                        category:
                            CATEGORY_MAP[
                            event.category
                            ],

                        coverImage:
                            absoluteEventCoverUrl(
                                event,
                            ),

                        startsAt:
                            event.startsAt.toISOString(),

                        // When ticket sales close (may be after the start,
                        // Cantina item 2), for the app's top countdown.
                        salesCloseAt:
                            eventSalesCloseAt(
                                event,
                            ).toISOString(),

                        doorsOpenAt:
                            event.doorsOpenAt
                                ?.toISOString() ??
                            null,

                        timezone:
                            event.timezone,

                        minimumAge:
                            event.minimumAge ??
                            null,

                        location: {
                            venueName:
                                event.location
                                    .venueName,

                            addressLine1:
                                event.location
                                    .addressLine1 ??
                                null,

                            city:
                                event.location
                                    .city,

                            region:
                                event.location
                                    .region ??
                                null,

                            country:
                                event.location
                                    .country,

                            latitude:
                                coordinates?.[1] ??
                                null,

                            longitude:
                                coordinates?.[0] ??
                                null,
                        },

                        gallery,
                    },

                    tiers:
                        serializedTiers,

                    customerServiceFeeRateBps,

                    // TicketTock tickets resold on TockTrade for this
                    // event: { count, fromPrice (minor units, what the
                    // buyer pays), currency }, or null when none.
                    resaleSummary,
                },
            },
            {
                headers: {
                    ...mobileCorsHeaders,

                    "Cache-Control":
                        "no-store",
                },
            },
        )
    } catch (error) {
        console.error(
            "Mobile event details failed:",
            error,
        )

        return NextResponse.json(
            {
                ok: false,

                error:
                    "event_unavailable",
            },
            {
                status: 500,

                headers: {
                    ...mobileCorsHeaders,

                    "Cache-Control":
                        "no-store",
                },
            },
        )
    }
}