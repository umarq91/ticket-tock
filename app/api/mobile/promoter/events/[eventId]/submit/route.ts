import {
    Types,
} from "mongoose"

import {
    NextRequest,
    NextResponse,
} from "next/server"

import {
    dbConnect,
} from "@/lib/dbConnect"

import {
    validateEventForSubmission,
} from "@/lib/events/validateEventForSubmission"

import {
    mobileCorsHeaders,
    mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
    requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import {
    publishSubmittedEventIfTrusted,
} from "@/lib/events/publishSubmittedEventIfTrusted"

import {
  authorizeEventAccess,
} from "@/lib/team/access"
import Event from "@/models/Event"
import User from "@/models/User"
import { syncNotifications } from "@/lib/notifications/sync"

export const dynamic =
    "force-dynamic"

export const runtime =
    "nodejs"

interface RouteProps {
    params:
    Promise<{
        eventId:
        string
    }>
}

function mobileError(
    code:
        string,
    status:
        number,
    extra?:
        Record<
            string,
            unknown
        >,
) {
    return NextResponse.json(
        {
            ok:
                false,

            error: {
                code,
            },

            ...extra,
        },
        {
            status,

            headers:
                mobileCorsHeaders,
        },
    )
}

function mobileSuccess(
    data:
        unknown,
) {
    return NextResponse.json(
        {
            ok:
                true,

            data,
        },
        {
            status:
                200,

            headers:
                mobileCorsHeaders,
        },
    )
}

export function OPTIONS() {
    return mobileOptionsResponse()
}

export async function POST(
    request:
        NextRequest,
    {
        params,
    }:
        RouteProps,
) {
    const authenticatedUser =
        await requireMobileUser(
            request,
        )

    if (!authenticatedUser) {
        return mobileError(
            "authentication_required",
            401,
        )
    }

    const {
        eventId,
    } =
        await params

    if (
        !Types.ObjectId.isValid(
            eventId,
        )
    ) {
        return mobileError(
            "invalid_event_id",
            400,
        )
    }

    await dbConnect()

    const event =
        await Event.findById(
            eventId,
        )

    if (!event) {
        return mobileError(
            "event_not_found",
            404,
        )
    }

    // Admin, the owner, or a team member with events.publish
    // (Cantina item 6).
    const authorized =
        await authorizeEventAccess({
            userId:
                authenticatedUser.id,
            eventId,
            permission:
                "events.publish",
        })

    if (!authorized.ok) {
        return mobileError(
            authorized.error,
            authorized.status,
        )
    }

    // The promoter account (owner) must be approved.
    if (!authorized.access.isAdmin) {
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
            return mobileError(
                "promoter_not_approved",
                403,
            )
        }
    }

    if (
        ![
            "draft",
            "rejected",
        ].includes(
            event.status,
        )
    ) {
        return mobileError(
            "event_not_submittable",
            409,
        )
    }

    const validation =
        await validateEventForSubmission(
            event,
        )

    if (
        !validation.valid
    ) {
        return NextResponse.json(
            {
                ok:
                    false,

                error: {
                    code:
                        "event_incomplete",

                    details: {
                        issues:
                            validation.issues,
                    },
                },
            },
            {
                status:
                    422,

                headers:
                    mobileCorsHeaders,
            },
        )
    }

    event.status =
        "pending_review"

    event.submittedAt =
        new Date()

    event.reviewedAt =
        null

    event.reviewedBy =
        null

    event.rejectionReason =
        null

    await event.save()

    // Admins and approved promoters do not need per-event review: publish now.
    // If publishing fails, the event stays in the admin review queue.
    const status =
        await publishSubmittedEventIfTrusted({
            eventId:
                event._id,

            submittedBy:
                authenticatedUser.id,

            trustedAs:
                authorized.access.isAdmin
                    ? undefined
                    : authorized.promoterId,
        })

    await syncNotifications("event", event._id)

    return mobileSuccess({
        event: {
            id:
                event._id.toString(),

            status,

            submittedAt:
                event.submittedAt
                    .toISOString(),
        },
    })
}