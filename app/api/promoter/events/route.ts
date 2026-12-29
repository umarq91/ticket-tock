// app/api/promoter/events/route.ts

import {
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
    createEventSlug,
} from "@/lib/events/createEventSlug"
import {
    createEventSchema,
} from "@/lib/validation/event"
import {
  can,
} from "@/lib/team/permissions"
import {
  logTeamActivity,
} from "@/lib/team/access"
import {
  getWebActingPromoter,
} from "@/lib/team/context"
import Event from "@/models/Event"
import User from "@/models/User"
import { translateLocalizedFields } from "@/lib/translation/deepl"

export async function GET() {
    const session =
        await auth()

    if (!session?.user?.id) {
        return apiError(
            "authentication_required",
            401,
        )
    }

    await dbConnect()

    // Admins see every event; everyone else the events of the promoter
    // account (their own or their team's) they act for (Cantina item 6).
    let promoterFilter:
        | Record<string, never>
        | { promoterId: Types.ObjectId }

    if (session.user.role === "admin") {
        promoterFilter = {}
    } else {
        const acting =
            await getWebActingPromoter(
                session.user.id,
                {
                    strict: false,
                },
            )

        // Door-only members don't get the event list (drafts included).
        if (
            !acting ||
            (
                !can(
                    acting.access,
                    "events.edit",
                ) &&
                !can(
                    acting.access,
                    "sales.view",
                )
            )
        ) {
            return apiError(
                "access_denied",
                403,
            )
        }

        promoterFilter = {
            promoterId:
                new Types.ObjectId(
                    acting.access.promoterId,
                ),
        }
    }

    const query =
        promoterFilter

    const events =
        await Event.find(query)
            .select(
                [
                    "slug",
                    "content",
                    "category",
                    "status",
                    "visibility",
                    "startsAt",
                    "endsAt",
                    "location",
                    "coverImage",
                    "galleryImages",
                    "featured",
                    "createdAt",
                    "updatedAt",
                ].join(" "),
            )
            .sort({
                createdAt: -1,
            })
            .lean()

    return apiSuccess({
        events: events.map(
            (event) => ({
                id:
                    event._id.toString(),
                slug: event.slug,
                content: event.content,
                category:
                    event.category,
                status: event.status,
                visibility:
                    event.visibility,
                startsAt:
                    event.startsAt,
                endsAt:
                    event.endsAt,
                location:
                    event.location,
                coverImage:
                    event.coverImage ??
                    null,

                galleryImages:
                    event.galleryImages ??
                    [],
                featured:
                    event.featured,
                createdAt:
                    event.createdAt,
                updatedAt:
                    event.updatedAt,
            }),
        ),
    })
}

export async function POST(
    request: NextRequest,
) {
    const session =
        await auth()

    if (!session?.user?.id) {
        return apiError(
            "authentication_required",
            401,
        )
    }

    // The owner, an admin creating their own, or a team member who may
    // create events for the promoter account they act for (Cantina item 6).
    const acting =
        await getWebActingPromoter(
            session.user.id,
        )

    if (
        !acting ||
        !can(
            acting.access,
            "events.create",
        )
    ) {
        return apiError(
            "access_denied",
            403,
        )
    }

    if (!acting.access.isAdmin) {
        await dbConnect()

        const owner =
            await User.findById(
                acting.access.promoterId,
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
        createEventSchema.safeParse(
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

    const input =
        validationResult.data

    const now =
        new Date()

    let sourceLocale =
        input.sourceLocaleHint

    let translatedContent:
        | Awaited<
            ReturnType<
                typeof translateLocalizedFields<{
                    title: string
                    summary: string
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
            "Initial event translation failed:",
            error,
        )
    }

    await dbConnect()

    const promoterId =
        new Types.ObjectId(
            acting.access.promoterId,
        )

    const primaryTitle =
        input.content.title

    const slug =
        createEventSlug(
            primaryTitle,
        )

    try {
        const event =
            await Event.create({
                promoterId,

                // New events hide how many tickets are left until the promoter
                // shows them (Cantina item 5).
                ticketsRemainingDisplay:
                    "hidden",

                venueId: null,

                slug,

                sourceLocale,

                content: translatedContent
                    ? {
                        es: {
                            title:
                                translatedContent.es
                                    .title,

                            shortDescription:
                                translatedContent.es
                                    .summary,

                            description:
                                translatedContent.es
                                    .description,

                            translationSource:
                                sourceLocale ===
                                    "es-MX"
                                    ? "provider"
                                    : "machine",

                            translationStatus:
                                sourceLocale ===
                                    "es-MX"
                                    ? "original"
                                    : "ready",

                            updatedAt: now,
                        },

                        en: {
                            title:
                                translatedContent.en
                                    .title,

                            shortDescription:
                                translatedContent.en
                                    .summary,

                            description:
                                translatedContent.en
                                    .description,

                            translationSource:
                                sourceLocale === "en"
                                    ? "provider"
                                    : "machine",

                            translationStatus:
                                sourceLocale === "en"
                                    ? "original"
                                    : "ready",

                            updatedAt: now,
                        },

                        pt: {
                            title:
                                translatedContent.pt
                                    .title,

                            shortDescription:
                                translatedContent.pt
                                    .summary,

                            description:
                                translatedContent.pt
                                    .description,

                            translationSource:
                                sourceLocale ===
                                    "pt-BR"
                                    ? "provider"
                                    : "machine",

                            translationStatus:
                                sourceLocale ===
                                    "pt-BR"
                                    ? "original"
                                    : "ready",

                            updatedAt: now,
                        },
                    }
                    : {
                        [sourceLocale === "en"
                            ? "en"
                            : sourceLocale ===
                                "pt-BR"
                                ? "pt"
                                : "es"]: {
                            title:
                                input.content.title,

                            shortDescription:
                                input.content.summary,

                            description:
                                input.content.description,

                            translationSource:
                                "provider",

                            translationStatus:
                                "original",

                            updatedAt: now,
                        },
                    },

                category:
                    input.category,

                status: "draft",

                visibility:
                    input.visibility,

                featured: false,

                coverImage: null,

                galleryImages: [],

                startsAt:
                    input.startsAt,

                endsAt:
                    input.endsAt,

                timezone:
                    input.timezone,

                location: {
                    venueName:
                        input.location
                            .venueName,

                    addressLine1:
                        input.location
                            .addressLine1,

                    addressLine2:
                        input.location
                            .addressLine2 ??
                        null,

                    city:
                        input.location.city,

                    region:
                        input.location
                            .region ??
                        null,

                    postalCode:
                        input.location
                            .postalCode ??
                        null,

                    country:
                        input.location.country,

                    countryCode:
                        input.location
                            .countryCode,

                    timezone:
                        input.location
                            .timezone,

                    mapboxId:
                        input.location
                            .mapboxId ??
                        null,

                    geo:
                        input.location.geo,
                },

                salesStartAt:
                    input.salesStartAt,

                salesEndAt:
                    input.salesEndAt,

                minimumAge:
                    input.minimumAge ??
                    null,

                translationStatus:
                    translatedContent
                        ? "complete"
                        : "pending",

                submittedAt: null,

                publishedAt: null,

                reviewedAt: null,

                reviewedBy: null,

                rejectionReason: null,
            })

        // Who created it, for the team's activity log (Cantina item 6).
        await logTeamActivity({
            ownerId:
                acting.access.promoterId,
            actorId:
                session.user.id,
            action:
                "event.created",
            eventId:
                event._id.toString(),
            detail:
                primaryTitle,
        })

        return apiSuccess(
            {
                event: {
                    id:
                        event._id.toString(),
                    slug: event.slug,
                    status:
                        event.status,
                },
            },
            201,
        )
    } catch (error) {
        console.error(
            "Event creation error:",
            error instanceof Error
                ? {
                    name: error.name,
                    message:
                        error.message,
                    stack:
                        error.stack,
                }
                : error,
        )

        return apiError(
            "event_creation_failed",
            500,
        )
    }
}