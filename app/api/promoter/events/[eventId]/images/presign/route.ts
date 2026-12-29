// app/api/promoter/events/[eventId]/images/presign/route.ts

import {
  randomUUID,
} from "crypto"
import type {
  NextRequest,
} from "next/server"
import {
  Types,
} from "mongoose"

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
  createS3UploadUrl,
} from "@/lib/s3"
import {
  presignEventImageSchema,
} from "@/lib/validation/eventImage"
import {
  authorizeEventAccess,
} from "@/lib/team/access"
import Event from "@/models/Event"

interface RouteProps {
  params: Promise<{
    eventId: string
  }>
}

const extensions = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
} as const

export async function POST(
  request: NextRequest,
  {
    params,
  }: RouteProps,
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
  } = await params

  if (
    !Types.ObjectId.isValid(
      eventId,
    )
  ) {
    return apiError(
      "invalid_event_id",
      400,
    )
  }

  let body: unknown

  try {
    body =
      await request.json()
  } catch {
    return apiError(
      "invalid_json",
      400,
    )
  }

  const validation =
    presignEventImageSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return apiError(
      "validation_failed",
      422,
      validation.error.flatten(),
    )
  }

  await dbConnect()

  const event =
    await Event.findById(eventId)
      .select(
        "promoterId status galleryImages",
      )
      .lean()

  if (!event) {
    return apiError(
      "event_not_found",
      404,
    )
  }

  // Admin, the owner, or a team member who may edit events (Cantina
  // item 6).
  const authorized =
    await authorizeEventAccess({
      userId:
        session.user.id,
      eventId,
      permission:
        "events.edit",
    })

  if (!authorized.ok) {
    return apiError(
      authorized.error,
      authorized.status,
    )
  }

  // Same rule as saving the image: live (published, paused) events too
  // (Cantina item 4).
  if (
    ![
      "draft",
      "rejected",
      "published",
      "paused",
    ].includes(event.status)
  ) {
    return apiError(
      "event_not_editable",
      409,
    )
  }

  if (
    validation.data.kind ===
      "gallery" &&
    (event.galleryImages?.length ??
      0) >= 12
  ) {
    return apiError(
      "gallery_limit_reached",
      409,
    )
  }

  const extension =
    extensions[
      validation.data
        .mimeType
    ]

  const key =
    `events/${eventId}/${validation.data.kind}/${randomUUID()}.${extension}`

  try {
    const uploadUrl =
      await createS3UploadUrl({
        key,
        contentType:
          validation.data
            .mimeType,
      })

    return apiSuccess({
      key,
      uploadUrl,
      expiresIn: 300,
    })
  } catch (error) {
    console.error(
      "S3 presign error:",
      error,
    )

    return apiError(
      "image_upload_initialisation_failed",
      500,
    )
  }
}