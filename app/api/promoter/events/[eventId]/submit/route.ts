// api/promoter/events/[eventId]/submit

import {
  Types,
} from "mongoose"
import {
  NextResponse,
} from "next/server"

import {
  auth,
} from "@/auth"
import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  publishSubmittedEventIfTrusted,
} from "@/lib/events/publishSubmittedEventIfTrusted"
import {
  validateEventForSubmission,
} from "@/lib/events/validateEventForSubmission"
import {
  authorizeEventAccess,
} from "@/lib/team/access"
import Event from "@/models/Event"
import User from "@/models/User"
import { syncNotifications } from "@/lib/notifications/sync"

interface SubmitEventRouteProps {
  params: Promise<{
    eventId: string
  }>
}

export async function POST(
  _request: Request,
  {
    params,
  }: SubmitEventRouteProps,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "authentication_required",
      },
      {
        status: 401,
      },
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
    return NextResponse.json(
      {
        ok: false,
        error:
          "invalid_event_id",
      },
      {
        status: 400,
      },
    )
  }

  await dbConnect()

  const event =
    await Event.findById(
      eventId,
    )

  if (!event) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "event_not_found",
      },
      {
        status: 404,
      },
    )
  }

  // Admin, the owner, or a team member who may publish (Cantina item 6).
  const authorized =
    await authorizeEventAccess({
      userId:
        session.user.id,
      eventId,
      permission:
        "events.publish",
    })

  if (!authorized.ok) {
    return NextResponse.json(
      {
        ok: false,
        error:
          authorized.error,
      },
      {
        status:
          authorized.status,
      },
    )
  }

  // The promoter account (owner) must be approved, whoever submits.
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
      return NextResponse.json(
        {
          ok: false,
          error:
            "promoter_not_approved",
        },
        {
          status: 403,
        },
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
    return NextResponse.json(
      {
        ok: false,
        error:
          "event_not_submittable",
      },
      {
        status: 409,
      },
    )
  }

  const validation =
    await validateEventForSubmission(
      event,
    )

  if (!validation.valid) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "event_incomplete",

        issues:
          validation.issues,
      },
      {
        status: 422,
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
        session.user.id,

      trustedAs:
        authorized.access.isAdmin
          ? undefined
          : authorized.promoterId,
    })

  await syncNotifications("event", event._id)

  return NextResponse.json({
    ok: true,

    event: {
      id:
        event._id.toString(),

      status,

      submittedAt:
        event.submittedAt,
    },
  })
}