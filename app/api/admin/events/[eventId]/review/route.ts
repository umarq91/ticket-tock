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
  publishPendingEvent,
} from "@/lib/events/publishPendingEvent"
import {
  validateEventForSubmission,
} from "@/lib/events/validateEventForSubmission"
import {
  eventReviewSchema,
} from "@/lib/validation/eventReview"
import Event from "@/models/Event"
import { syncNotifications } from "@/lib/notifications/sync"

interface ReviewEventRouteProps {
  params: Promise<{
    eventId: string
  }>
}

export async function POST(
  request: Request,
  {
    params,
  }: ReviewEventRouteProps,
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

  if (
    session.user.role !==
    "admin"
  ) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "admin_required",
      },
      {
        status: 403,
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

  let requestBody: unknown

  try {
    requestBody =
      await request.json()
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error:
          "invalid_json",
      },
      {
        status: 400,
      },
    )
  }

  const validationResult =
    eventReviewSchema.safeParse(
      requestBody,
    )

  if (
    !validationResult.success
  ) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "validation_failed",
      },
      {
        status: 422,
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

  if (
    event.status !==
    "pending_review"
  ) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "event_not_pending_review",
      },
      {
        status: 409,
      },
    )
  }

  const review =
    validationResult.data

  if (
    review.decision ===
    "reject"
  ) {
    event.status =
      "rejected"

    event.reviewedAt =
      new Date()

    event.reviewedBy =
      new Types.ObjectId(
        session.user.id,
      )

    event.rejectionReason =
      review.reason

    await event.save()
    await syncNotifications("event", event._id)

    return NextResponse.json({
      ok: true,

      event: {
        id:
          event._id.toString(),

        status:
          event.status,

        rejectionReason:
          event.rejectionReason,
      },
    })
  }

  const submissionValidation =
    await validateEventForSubmission(
      event,
    )

  if (
    !submissionValidation.valid
  ) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "event_no_longer_valid",

        issues:
          submissionValidation.issues,
      },
      {
        status: 422,
      },
    )
  }

  try {
    await publishPendingEvent({
      eventId:
        event._id,

      publishedBy:
        session.user.id,
    })

    return NextResponse.json({
      ok: true,

      event: {
        id:
          event._id.toString(),

        status:
          "published",
      },
    })
  } catch (error) {
    console.error(
      "Event approval error:",
      error,
    )

    return NextResponse.json(
      {
        ok: false,

        error:
          error instanceof Error
            ? error.message
            : "event_approval_failed",
      },
      {
        status: 409,
      },
    )
  }
}