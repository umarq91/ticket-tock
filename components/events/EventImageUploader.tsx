// components/events/EventImageUploader.tsx

"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ImagePlus,
  LoaderCircle,
  Star,
  Trash2,
} from "lucide-react"
import {
  useState,
} from "react"
import {
  useTranslations,
} from "next-intl"

interface UploadedImage {
  key: string
  url: string
  alt:
    | string
    | null
}

interface EventImageUploaderProps {
  eventId: string
  initialCover:
    | UploadedImage
    | null
  initialGallery:
    UploadedImage[]
  // Set when the event is already live: images save as they upload, so the
  // last button opens the event page instead of the publish step.
  liveSlug?: string | null
  // False once a live event is over: its public page is gone, so the last
  // button goes back to the dashboard.
  livePageOpen?: boolean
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

const acceptedTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]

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

export function EventImageUploader({
  eventId,
  initialCover,
  initialGallery,
  liveSlug = null,
  livePageOpen = true,
}: EventImageUploaderProps) {
  const router = useRouter()

  const t =
    useTranslations(
      "EventImageUploader",
    )

  const [
    cover,
    setCover,
  ] = useState(initialCover)

  const [
    gallery,
    setGallery,
  ] = useState(
    initialGallery,
  )

  const [
    uploading,
    setUploading,
  ] = useState(false)

  const [
    errorCode,
    setErrorCode,
  ] = useState<
    string | null
  >(null)

  async function uploadFile(
    file: File,
    kind:
      | "cover"
      | "gallery",
  ) {
    if (
      !acceptedTypes.includes(
        file.type,
      )
    ) {
      throw new Error(
        "invalid_file_type",
      )
    }

    if (
      file.size >
      10 * 1024 * 1024
    ) {
      throw new Error(
        "file_too_large",
      )
    }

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
            size: file.size,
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
            image?: UploadedImage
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

  async function handleCover(
    file: File | undefined,
  ) {
    if (!file) {
      return
    }

    setUploading(true)
    setErrorCode(null)

    try {
      const image =
        await uploadFile(
          file,
          "cover",
        )

      setCover(image)
    } catch (error) {
      setErrorCode(
        error instanceof Error
          ? error.message
          : "unknown_error",
      )
    } finally {
      setUploading(false)
    }
  }

  async function handleGallery(
    files: FileList | null,
  ) {
    if (!files?.length) {
      return
    }

    setUploading(true)
    setErrorCode(null)

    try {
      const remainingSlots =
        12 -
        gallery.length

      const selectedFiles =
        Array.from(files).slice(
          0,
          remainingSlots,
        )

      const uploadedImages:
        UploadedImage[] = []

      for (
        const file of
        selectedFiles
      ) {
        uploadedImages.push(
          await uploadFile(
            file,
            "gallery",
          ),
        )
      }

      setGallery(
        (current) => [
          ...current,
          ...uploadedImages,
        ],
      )
    } catch (error) {
      setErrorCode(
        error instanceof Error
          ? error.message
          : "unknown_error",
      )
    } finally {
      setUploading(false)
    }
  }

  async function removeImage(
    image: UploadedImage,
  ) {
    setErrorCode(null)

    const response =
      await fetch(
        `/api/promoter/events/${eventId}/images`,
        {
          method: "DELETE",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify({
            key: image.key,
          }),
        },
      )

    if (!response.ok) {
      setErrorCode(
        "image_deletion_failed",
      )

      return
    }

    if (
      cover?.key ===
      image.key
    ) {
      setCover(null)
    }

    setGallery(
      (current) =>
        current.filter(
          (item) =>
            item.key !==
            image.key,
        ),
    )
  }

  return (
    <div className="mt-6 space-y-6">
      {errorCode && (
        <div
          role="alert"
          className="rounded-2xl border border-red-400/15 bg-red-400/5 p-4 text-sm text-red-200"
        >
          {t.has(
            `errors.${errorCode}`,
          )
            ? t(
                `errors.${errorCode}`,
              )
            : t(
                "errors.unknown_error",
              )}
        </div>
      )}

      <section className="setup-panel rounded-3xl border border-white/10 bg-[#111316] p-6 sm:p-8">
        <h2 className="text-xl font-bold text-white">
          {t("cover.title")}
        </h2>

        <p className="mt-2 text-sm text-white/75">
          {t(
            "cover.description",
          )}
        </p>

        {cover && (
          <div className="relative mt-6 overflow-hidden rounded-2xl">
            <img
              src={cover.url}
              alt={
                cover.alt ??
                ""
              }
              className="aspect-[16/9] w-full object-cover"
            />

            <span className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-[#c7ff1a] px-3 py-1 text-xs font-bold text-black">
              <Star className="h-3.5 w-3.5" />
              {t("cover.badge")}
            </span>

            <button
              type="button"
              onClick={() =>
                removeImage(
                  cover,
                )
              }
              className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/70 text-white"
              aria-label={
                t(
                  "actions.removeCover",
                )
              }
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}

        <label className="setup-upload mt-6 flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-white/15 px-6 py-10 text-sm font-semibold text-white/60 transition hover:border-[#c7ff1a]/40 hover:text-[#c7ff1a]">
          {uploading ? (
            <LoaderCircle className="h-5 w-5 animate-spin" />
          ) : (
            <ImagePlus className="h-5 w-5" />
          )}

          {cover
            ? t(
                "actions.replaceCover",
              )
            : t(
                "actions.uploadCover",
              )}

          <input
            type="file"
            accept={acceptedTypes.join(
              ",",
            )}
            disabled={uploading}
            onChange={(event) =>
              handleCover(
                event.target
                  .files?.[0],
              )
            }
            className="sr-only"
          />
        </label>
      </section>

      <section className="setup-panel rounded-3xl border border-white/10 bg-[#111316] p-6 sm:p-8">
        <h2 className="text-xl font-bold text-white">
          {t("gallery.title")}
        </h2>

        <p className="mt-2 text-sm text-white/75">
          {t(
            "gallery.description",
            {
              count:
                gallery.length,
            },
          )}
        </p>

        {gallery.length > 0 && (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {gallery.map(
              (image) => (
                <div
                  key={
                    image.key
                  }
                  className="group relative overflow-hidden rounded-2xl"
                >
                  <img
                    src={
                      image.url
                    }
                    alt={
                      image.alt ??
                      ""
                    }
                    className="aspect-[4/3] w-full object-cover"
                  />

                  <button
                    type="button"
                    onClick={() =>
                      removeImage(
                        image,
                      )
                    }
                    aria-label={
                      t(
                        "actions.removeGalleryImage",
                      )
                    }
                    className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ),
            )}
          </div>
        )}

        {gallery.length < 12 && (
          <label className="setup-upload mt-6 flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-white/15 px-6 py-10 text-sm font-semibold text-white/60 transition hover:border-[#c7ff1a]/40 hover:text-[#c7ff1a]">
            {uploading ? (
              <LoaderCircle className="h-5 w-5 animate-spin" />
            ) : (
              <ImagePlus className="h-5 w-5" />
            )}

            {t(
              "actions.addGalleryImages",
            )}

            <input
              type="file"
              multiple
              accept={acceptedTypes.join(
                ",",
              )}
              disabled={uploading}
              onChange={(event) =>
                handleGallery(
                  event.target
                    .files,
                )
              }
              className="sr-only"
            />
          </label>
        )}
      </section>

      <div className="flex flex-col justify-between gap-3 border-t border-white/5 pt-6 sm:flex-row">
        <Link
          href={`/dashboard/events/${eventId}/edit?section=tickets`}
          className="h-11 rounded-full border border-white/10 px-6 text-center text-sm font-semibold leading-[44px] text-white"
        >
          {t(
            "actions.backToTickets",
          )}
        </Link>

        <button
          type="button"
          onClick={() =>
            router.push(
              liveSlug
                ? livePageOpen
                  ? `/events/${liveSlug}`
                  : "/dashboard"
                : `/dashboard/events/${eventId}/edit?section=review`,
            )
          }
          // No cover needed: the event gets the branded default cover.
          disabled={
            uploading
          }
          className="h-11 rounded-full bg-[#c7ff1a] px-6 text-sm font-bold text-black disabled:opacity-40"
        >
          {liveSlug
            ? livePageOpen
              ? t("actions.doneLive")
              : t("actions.doneEnded")
            : t(
              "actions.continue",
            )}
        </button>
      </div>
    </div>
  )
}