"use client"

import {
  LoaderCircle,
  Trash2,
} from "lucide-react"
import {
  useRouter,
} from "next/navigation"
import {
  useState,
} from "react"
import {
  useTranslations,
} from "next-intl"

interface DeleteEventButtonProps {
  eventId: string
  eventTitle: string
}

interface DeleteEventResponse {
  ok: boolean

  error?: {
    code?: string
  }
}

export function DeleteEventButton({
  eventId,
  eventTitle,
}: DeleteEventButtonProps) {
  const t =
    useTranslations(
      "Dashboard.promoter.events",
    )

  const router =
    useRouter()

  const [
    deleting,
    setDeleting,
  ] = useState(false)

  const [
    errorCode,
    setErrorCode,
  ] = useState<
    string | null
  >(null)

  async function handleDelete() {
    if (deleting) {
      return
    }

    const confirmed =
      window.confirm(
        t("deleteConfirmation", {
          title: eventTitle,
        }),
      )

    if (!confirmed) {
      return
    }

    setDeleting(true)
    setErrorCode(null)

    try {
      const response =
        await fetch(
          `/api/promoter/events/${eventId}`,
          {
            method:
              "DELETE",
          },
        )

      const result =
        (await response.json()) as
          DeleteEventResponse

      if (
        !response.ok ||
        !result.ok
      ) {
        setErrorCode(
          result.error?.code ??
            "event_deletion_failed",
        )

        return
      }

      router.refresh()
    } catch (error) {
      console.error(
        "Delete event error:",
        error,
      )

      setErrorCode(
        "network_error",
      )
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={
          handleDelete
        }
        disabled={
          deleting
        }
        className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-red-400/20 px-4 text-sm font-semibold text-red-300 transition hover:border-red-400/40 hover:bg-red-400/5 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {deleting ? (
          <LoaderCircle
            aria-hidden="true"
            className="h-4 w-4 animate-spin"
          />
        ) : (
          <Trash2
            aria-hidden="true"
            className="h-4 w-4"
          />
        )}

        {deleting
          ? t("deleting")
          : t("delete")}
      </button>

      {errorCode && (
        <p
          role="alert"
          className="mt-2 max-w-64 text-xs leading-5 text-red-300"
        >
          {t.has(
            `deleteErrors.${errorCode}`,
          )
            ? t(
                `deleteErrors.${errorCode}`,
              )
            : t(
                "deleteErrors.event_deletion_failed",
              )}
        </p>
      )}
    </div>
  )
}