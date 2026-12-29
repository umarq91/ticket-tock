// lib/client/uploadEventImage.ts

export interface UploadedEventImage {
  key: string
  url: string

  alt:
    | string
    | null
}

interface ApiResponse {
  ok: boolean

  data?: Record<
    string,
    unknown
  >

  error?: {
    code?: string
  }
}

const ACCEPTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]

const MAX_IMAGE_SIZE =
  10 * 1024 * 1024

export function validateEventImage(
  file: File,
) {
  if (
    !ACCEPTED_IMAGE_TYPES.includes(
      file.type,
    )
  ) {
    throw new Error(
      "invalid_file_type",
    )
  }

  if (
    file.size >
    MAX_IMAGE_SIZE
  ) {
    throw new Error(
      "file_too_large",
    )
  }
}

async function getImageDimensions(
  file: File,
) {
  const bitmap =
    await createImageBitmap(
      file,
    )

  const dimensions = {
    width: bitmap.width,
    height: bitmap.height,
  }

  bitmap.close()

  return dimensions
}

export async function uploadEventImage({
  eventId,
  file,
  kind,
}: {
  eventId: string
  file: File

  kind:
    | "cover"
    | "gallery"
}): Promise<UploadedEventImage> {
  validateEventImage(
    file,
  )

  const presignResponse =
    await fetch(
      `/api/promoter/events/${eventId}/images/presign`,
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json",
        },

        body: JSON.stringify({
          filename:
            file.name,

          mimeType:
            file.type,

          size:
            file.size,

          kind,
        }),
      },
    )

  const presignResult =
    (await presignResponse.json()) as
      ApiResponse & {
        data?: {
          key?: string
          uploadUrl?: string
        }
      }

  const key =
    presignResult.data?.key

  const uploadUrl =
    presignResult.data
      ?.uploadUrl

  if (
    !presignResponse.ok ||
    !key ||
    !uploadUrl
  ) {
    throw new Error(
      presignResult.error
        ?.code ??
        "upload_initialisation_failed",
    )
  }

  const uploadResponse =
    await fetch(
      uploadUrl,
      {
        method: "PUT",

        headers: {
          "Content-Type":
            file.type,
        },

        body: file,
      },
    )

  if (!uploadResponse.ok) {
    throw new Error(
      "s3_upload_failed",
    )
  }

  const dimensions =
    await getImageDimensions(
      file,
    )

  const confirmResponse =
    await fetch(
      `/api/promoter/events/${eventId}/images`,
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json",
        },

        body: JSON.stringify({
          key,
          kind,

          width:
            dimensions.width,

          height:
            dimensions.height,
        }),
      },
    )

  const confirmResult =
    (await confirmResponse.json()) as
      ApiResponse & {
        data?: {
          image?:
            UploadedEventImage
        }
      }

  if (
    !confirmResponse.ok ||
    !confirmResult.data
      ?.image
  ) {
    throw new Error(
      confirmResult.error
        ?.code ??
        "image_confirmation_failed",
    )
  }

  return confirmResult.data
    .image
}