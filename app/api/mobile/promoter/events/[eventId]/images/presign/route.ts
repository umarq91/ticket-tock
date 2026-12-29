import {
  randomUUID,
} from "crypto"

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
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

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
import User from "@/models/User"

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

const extensions = {
  "image/jpeg":
    "jpg",

  "image/png":
    "png",

  "image/webp":
    "webp",

  "image/avif":
    "avif",
} as const

function mobileError(
  code:
    string,
  status:
    number,
  details?:
    unknown,
) {
  return NextResponse.json(
    {
      ok:
        false,

      error: {
        code,

        ...(details !==
          undefined
          ? {
            details,
          }
          : {}),
      },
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

  let requestBody:
    unknown

  try {
    requestBody =
      await request.json()
  } catch {
    return mobileError(
      "invalid_json",
      400,
    )
  }

  const validation =
    presignEventImageSchema.safeParse(
      requestBody,
    )

  if (
    !validation.success
  ) {
    return mobileError(
      "validation_failed",
      422,
      validation.error.flatten(),
    )
  }

  await dbConnect()

  const event =
    await Event.findById(
      eventId,
    )
      .select(
        [
          "promoterId",
          "status",
          "galleryImages",
        ].join(" "),
      )
      .lean()

  if (!event) {
    return mobileError(
      "event_not_found",
      404,
    )
  }

  // Admin, the owner, or a team member with events.edit
  // (Cantina item 6).
  const authorized =
    await authorizeEventAccess({
      userId:
        authenticatedUser.id,
      eventId,
      permission:
        "events.edit",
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

  // Same rule as saving the image: live (published, paused) events too
  // (Cantina item 4).
  if (
    ![
      "draft",
      "rejected",
      "published",
      "paused",
    ].includes(
      event.status,
    )
  ) {
    return mobileError(
      "event_not_editable",
      409,
    )
  }

  if (
    validation.data.kind ===
    "gallery" &&
    (
      event.galleryImages
        ?.length ??
      0
    ) >= 12
  ) {
    return mobileError(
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

    return mobileSuccess({
      key,

      uploadUrl,

      expiresIn:
        300,
    })
  } catch (error) {
    console.error(
      "Mobile S3 presign error:",
      error,
    )

    return mobileError(
      "image_upload_initialisation_failed",
      500,
    )
  }
}