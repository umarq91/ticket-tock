// app/api/promoter/events/[eventId]/images/route.ts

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
  deleteS3Object,
  getS3PublicUrl,
  inspectS3Object,
} from "@/lib/s3"
import {
  confirmEventImageSchema,
  deleteEventImageSchema,
  EVENT_IMAGE_TYPES,
  MAX_EVENT_IMAGE_SIZE,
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

async function getEditableEvent(
  eventId: string,
  userId: string,
  role: string,
) {
  if (
    !Types.ObjectId.isValid(
      eventId,
    )
  ) {
    return {
      error: apiError(
        "invalid_event_id",
        400,
      ),
    }
  }

  await dbConnect()

  const event =
    await Event.findById(
      eventId,
    )

  if (!event) {
    return {
      error: apiError(
        "event_not_found",
        404,
      ),
    }
  }

  // Admin, the owner, or a team member who may edit events (Cantina
  // item 6). The role argument is kept for callers; access comes from the
  // database.
  void role

  const authorized =
    await authorizeEventAccess({
      userId,
      eventId,
      permission:
        "events.edit",
    })

  if (!authorized.ok) {
    return {
      error: apiError(
        authorized.error,
        authorized.status,
      ),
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
    ].includes(event.status)
  ) {
    return {
      error: apiError(
        "event_not_editable",
        409,
      ),
    }
  }

  return {
    event,
  }
}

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
    confirmEventImageSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return apiError(
      "validation_failed",
      422,
      validation.error.flatten(),
    )
  }

  const result =
    await getEditableEvent(
      eventId,
      session.user.id,
      session.user.role,
    )

  if (result.error) {
    return result.error
  }

  const {
    event,
  } = result

  if (!event) {
    return apiError(
      "event_not_found",
      404,
    )
  }

  const {
    key,
    kind,
    alt,
    width,
    height,
  } = validation.data

  const expectedPrefix =
    `events/${eventId}/${kind}/`

  if (
    !key.startsWith(
      expectedPrefix,
    )
  ) {
    return apiError(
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

    console.log("EVENT IMAGE S3 INSPECTION", {
      key,
      contentType: object.ContentType,
      contentLength: object.ContentLength,
      allowedTypes: EVENT_IMAGE_TYPES,
      maxSize: MAX_EVENT_IMAGE_SIZE,
    })

    if (
      !mimeType ||
      !EVENT_IMAGE_TYPES.includes(
        mimeType as
        (typeof EVENT_IMAGE_TYPES)[number],
      ) ||
      !size ||
      size >
      MAX_EVENT_IMAGE_SIZE
    ) {
      await deleteS3Object(
        key,
      )

      return apiError(
        "invalid_uploaded_image",
        422,
      )
    }

    const image = {
      key,
      url:
        getS3PublicUrl(
          key,
        ),
      alt:
        alt || null,
      width:
        width ?? null,
      height:
        height ?? null,
      mimeType,
      size,
      displayOrder:
        kind === "gallery"
          ? event.galleryImages
            .length
          : 0,
    }

    let replacedCoverKey:
      | string
      | null = null

    if (kind === "cover") {
      replacedCoverKey =
        event.coverImage
          ?.key ?? null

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

        return apiError(
          "gallery_limit_reached",
          409,
        )
      }

      const duplicate =
        event.galleryImages.some(
          (existingImage) =>
            existingImage.key ===
            key,
        )

      if (duplicate) {
        return apiError(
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
      replacedCoverKey !== key
    ) {
      try {
        await deleteS3Object(
          replacedCoverKey,
        )
      } catch (error) {
        console.error(
          "Old cover deletion failed:",
          error,
        )
      }
    }

    return apiSuccess(
      {
        image,
      },
      201,
    )
  } catch (error) {
    console.error(
      "Image confirmation error:",
      error,
    )

    return apiError(
      "image_confirmation_failed",
      500,
    )
  }
}

export async function DELETE(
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
    deleteEventImageSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return apiError(
      "validation_failed",
      422,
    )
  }

  const result =
    await getEditableEvent(
      eventId,
      session.user.id,
      session.user.role,
    )

  if (result.error) {
    return result.error
  }

  const event =
    result.event

  if (!event) {
    return apiError(
      "event_not_found",
      404,
    )
  }

  const {
    key,
  } = validation.data

  const isCover =
    event.coverImage?.key ===
    key

  const galleryIndex =
    event.galleryImages.findIndex(
      (image) =>
        image.key === key,
    )

  if (
    !isCover &&
    galleryIndex === -1
  ) {
    return apiError(
      "image_not_found",
      404,
    )
  }

  if (isCover) {
    event.coverImage = null
  } else {
    event.galleryImages.splice(
      galleryIndex,
      1,
    )

    event.galleryImages.forEach(
      (image, index) => {
        image.displayOrder =
          index
      },
    )
  }

  await event.save()

  try {
    await deleteS3Object(key)
  } catch (error) {
    console.error(
      "S3 image deletion failed:",
      error,
    )
  }

  return apiSuccess({
    deleted: true,
  })
}