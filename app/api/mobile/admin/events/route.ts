import { localeSchema } from "@/lib/validation/locale"
import {
    NextResponse,
} from "next/server"

import { absoluteEventCoverUrl } from "@/lib/events/defaultCover"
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

export const runtime =
    "nodejs"

const querySchema =
    z.object({
        query:
            z.string()
                .trim()
                .max(200)
                .default(""),

        locale:
            localeSchema
                .default("es-MX"),

        page:
            z.coerce
                .number()
                .int()
                .min(1)
                .default(1),

        pageSize:
            z.coerce
                .number()
                .int()
                .min(1)
                .max(100)
                .default(20),

        // "review" (the default, kept for older app versions) lists only
        // events waiting for review. "all" lists every event except drafts.
        scope:
            z.enum([
                "review",
                "all",
            ])
                .default("review"),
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

function escapeRegularExpression(
    value: string,
) {
    return value.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&",
    )
}

function selectContent(
    content: {
        es?: {
            title?: string
            shortDescription?: string | null
        } | null

        en?: {
            title?: string
            shortDescription?: string | null
        } | null

        pt?: {
            title?: string
            shortDescription?: string | null
        } | null
    } | null | undefined,

    locale:
        | "en"
        | "es-MX"
        | "pt-BR",
) {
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

    const url =
        new URL(
            request.url,
        )

    const validation =
        querySchema.safeParse({
            query:
                url.searchParams.get(
                    "query",
                ) ?? undefined,

            locale:
                url.searchParams.get(
                    "locale",
                ) ?? undefined,

            page:
                url.searchParams.get(
                    "page",
                ) ?? undefined,

            pageSize:
                url.searchParams.get(
                    "pageSize",
                ) ?? undefined,

            scope:
                url.searchParams.get(
                    "scope",
                ) ?? undefined,
        })

    if (!validation.success) {
        return jsonResponse(
            {
                success: false,
                error:
                    "validation_failed",

                details:
                    validation.error
                        .flatten(),
            },
            422,
        )
    }

    const {
        query,
        locale,
        page,
        pageSize,
        scope,
    } = validation.data

    try {
        await dbConnect()

        const search =
            query
                ? new RegExp(
                    escapeRegularExpression(
                        query,
                    ),
                    "i",
                )
                : null

        const filter = {
            status:
                scope === "all"
                    ? {
                        $ne:
                            "draft" as const,
                    }
                    : "pending_review" as const,

            ...(search
                ? {
                    $or: [
                        {
                            "content.es.title":
                                search,
                        },
                        {
                            "content.en.title":
                                search,
                        },
                        {
                            "content.pt.title":
                                search,
                        },
                        {
                            "location.venueName":
                                search,
                        },
                        {
                            "location.city":
                                search,
                        },
                    ],
                }
                : {}),
        }

        const [
            events,
            totalResults,
        ] = await Promise.all([
            Event.find(
                filter,
            )
                .select(
                    [
                        "content",
                        "coverImage",
                        "startsAt",
                        "endsAt",
                        "doorsOpenAt",
                        "timezone",
                        "location",
                        "category",
                        "sourceLocale",
                        "submittedAt",
                        "promoterId",
                        "status",
                        "slug",
                    ].join(" "),
                )
                .sort(
                    scope === "all"
                        ? {
                            startsAt: -1,
                        }
                        : {
                            submittedAt: 1,
                            createdAt: 1,
                        },
                )
                .skip(
                    (
                        page - 1
                    ) * pageSize,
                )
                .limit(
                    pageSize,
                )
                .lean(),

            Event.countDocuments(
                filter,
            ),
        ])

        const totalPages =
            Math.max(
                1,
                Math.ceil(
                    totalResults /
                    pageSize,
                ),
            )

        return jsonResponse({
            success: true,

            events:
                events.map(
                    (event) => {
                        const content =
                            selectContent(
                                event.content,
                                locale,
                            )

                        return {
                            id:
                                event._id
                                    .toString(),

                            promoterId:
                                event.promoterId
                                    .toString(),

                            status:
                                event.status,

                            slug:
                                event.slug,

                            title:
                                content?.title ??
                                "Untitled event",

                            shortDescription:
                                content
                                    ?.shortDescription ??
                                null,

                            category:
                                event.category,

                            sourceLocale:
                                event.sourceLocale,

                            coverImage:
                                absoluteEventCoverUrl(event),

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

                            submittedAt:
                                event.submittedAt
                                    ? event.submittedAt
                                        .toISOString()
                                    : null,

                            location: {
                                venueName:
                                    event.location
                                        .venueName,

                                city:
                                    event.location
                                        .city,

                                region:
                                    event.location
                                        .region ?? null,

                                country:
                                    event.location
                                        .country,
                            },
                        }
                    },
                ),

            pagination: {
                page,
                pageSize,
                totalResults,
                totalPages,

                hasNextPage:
                    page < totalPages,
            },
        })
    } catch (error) {
        console.error(
            "Mobile admin event queue failed:",
            error,
        )

        return jsonResponse(
            {
                success: false,
                error:
                    "event_queue_failed",
            },
            500,
        )
    }
}