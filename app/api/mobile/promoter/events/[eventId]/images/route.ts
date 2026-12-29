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
  deleteS3Object,
  getS3PublicUrl,
  inspectS3Object,
} from "@/lib/s3"

import {
  confirmEventImageSchema,
  EVENT_IMAGE_TYPES,
  MAX_EVENT_IMAGE_SIZE,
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
  status =
    200,
) {
  return NextResponse.json(
    {
      ok:
        true,

      data,
    },
    {
      status,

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
    confirmEventImageSchema.safeParse(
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

  // Images can change after publishing too (Cantina item 4), like ticket
  // types: drafts, rejected, published and paused events.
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

  const {
    key,
    kind,
    alt,
    width,
    height,
  } =
    validation.data

  const expectedPrefix =
    `events/${eventId}/${kind}/`

  if (
    !key.startsWith(
      expectedPrefix,
    )
  ) {
    return mobileError(
      "invalid_image_key",
      400,
    )
  }

  try {
    const object =
      await inspectS3Object(
        key,
      )

    const mimeType =
      object.ContentType

    const size =
      object.ContentLength

    const validMimeType =
      !!mimeType &&
      EVENT_IMAGE_TYPES.includes(
        mimeType as
        (
          typeof EVENT_IMAGE_TYPES
        )[number],
      )

    const validSize =
      typeof size === "number" &&
      size > 0 &&
      size <=
      MAX_EVENT_IMAGE_SIZE

    console.log(
      "MOBILE EVENT IMAGE INSPECTION",
      {
        key,
        mimeType,
        size,
        validMimeType,
        validSize,
        allowedTypes:
          EVENT_IMAGE_TYPES,
        maxSize:
          MAX_EVENT_IMAGE_SIZE,
      },
    )

    if (
      !validMimeType ||
      !validSize
    ) {
      console.error(
        "MOBILE EVENT IMAGE REJECTED",
        {
          key,
          mimeType,
          size,
          validMimeType,
          validSize,
          allowedTypes:
            EVENT_IMAGE_TYPES,
          maxSize:
            MAX_EVENT_IMAGE_SIZE,
        },
      )

      await deleteS3Object(
        key,
      )

      return mobileError(
        "invalid_uploaded_image",
        422,
        {
          mimeType:
            mimeType ??
            null,
          size:
            size ??
            null,
          validMimeType,
          validSize,
          allowedTypes:
            EVENT_IMAGE_TYPES,
          maxSize:
            MAX_EVENT_IMAGE_SIZE,
        },
      )
    }

    const image = {
      key,

      url:
        getS3PublicUrl(
          key,
        ),

      alt:
        alt ||
        null,

      width:
        width ??
        null,

      height:
        height ??
        null,

      mimeType,

      size,

      displayOrder:
        kind ===
          "gallery"
          ? event
            .galleryImages
            .length
          : 0,
    }

    let replacedCoverKey:
      | string
      | null =
      null

    if (
      kind ===
      "cover"
    ) {
      replacedCoverKey =
        event.coverImage
          ?.key ??
        null

      event.coverImage =
        image
    } else {
      if (
        event.galleryImages
          .length >= 12
      ) {
        await deleteS3Object(
          key,
        )

        return mobileError(
          "gallery_limit_reached",
          409,
        )
      }

      const duplicate =
        event.galleryImages.some(
          existingImage =>
            existingImage.key ===
            key,
        )

      if (duplicate) {
        return mobileError(
          "image_already_confirmed",
          409,
        )
      }

      event.galleryImages.push(
        image,
      )
    }

    await event.save()

    if (
      replacedCoverKey &&
      replacedCoverKey !==
      key
    ) {
      try {
        await deleteS3Object(
          replacedCoverKey,
        )
      } catch (error) {
        console.error(
          "Old mobile cover deletion failed:",
          error,
        )
      }
    }

    return mobileSuccess(
      {
        image,
      },
      201,
    )
  } catch (error) {
    console.error(
      "Mobile image confirmation error:",
      error,
    )

    return mobileError(
      "image_confirmation_failed",
      500,
    )
  }
}