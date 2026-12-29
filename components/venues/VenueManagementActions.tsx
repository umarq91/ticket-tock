"use client"

import {
  LoaderCircle,
  Pencil,
  Trash2,
} from "lucide-react"
import Link from "next/link"
import {
  useRouter,
} from "next/navigation"
import {
  useState,
} from "react"
import {
  useTranslations,
} from "next-intl"

import { HoldToConfirm, Toggle } from "@/components/motion"

interface VenueManagementActionsProps {
  venueId: string
  venueName: string
  active: boolean
  eventCount: number
}

interface VenueActionResponse {
  ok: boolean

  error?: {
    code?: string
  }
}

export function VenueManagementActions({
  venueId,
  venueName,
  active,
  eventCount,
}: VenueManagementActionsProps) {
  const t =
    useTranslations(
      "VenuesPage",
    )

  const ui =
    useTranslations(
      "UiDashboard.venues",
    )

  const router =
    useRouter()

  const [
    currentActive,
    setCurrentActive,
  ] = useState(active)

  const [
    action,
    setAction,
  ] = useState<
    | "status"
    | "delete"
    | null
  >(null)

  const [
    errorCode,
    setErrorCode,
  ] = useState<
    string | null
  >(null)

  async function updateStatus() {
    if (action) {
      return
    }

    const nextActive =
      !currentActive

    setAction("status")
    setErrorCode(null)

    try {
      const response =
        await fetch(
          `/api/promoter/venues/${venueId}`,
          {
            method: "PATCH",
            headers: {
              "Content-Type":
                "application/json",
            },
            body:
              JSON.stringify({
                active:
                  nextActive,
              }),
          },
        )

      const result =
        (await response.json()) as
          VenueActionResponse

      if (
        !response.ok ||
        !result.ok
      ) {
        setErrorCode(
          result.error?.code ??
            "venue_update_failed",
        )

        return
      }

      setCurrentActive(
        nextActive,
      )

      router.refresh()
    } catch {
      setErrorCode(
        "network_error",
      )
    } finally {
      setAction(null)
    }
  }

  async function deleteVenue() {
    if (
      action ||
      eventCount > 0
    ) {
      return
    }

    // The press-and-hold on the button is the confirmation (it used to be
    // a window.confirm with actions.deleteConfirmation).
    setAction("delete")
    setErrorCode(null)

    try {
      const response =
        await fetch(
          `/api/promoter/venues/${venueId}`,
          {
            method: "DELETE",
          },
        )

      const result =
        (await response.json()) as
          VenueActionResponse

      if (
        !response.ok ||
        !result.ok
      ) {
        setErrorCode(
          result.error?.code ??
            "venue_deletion_failed",
        )

        return
      }

      router.refresh()
    } catch {
      setErrorCode(
        "network_error",
      )
    } finally {
      setAction(null)
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Link
          href={`/dashboard/venues/${venueId}/edit`}
          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-line px-4 text-xs font-bold text-white/80 transition hover:border-white/40 hover:text-white active:scale-[.97]"
        >
          <Pencil aria-hidden className="h-4 w-4" />

          {t(
            "actions.edit",
          )}
        </Link>

        <HoldToConfirm
          tone="danger"
          onConfirm={
            deleteVenue
          }
          disabled={
            action !== null ||
            eventCount > 0
          }
          className="!min-h-10 gap-2 !px-4 !text-xs disabled:cursor-not-allowed disabled:opacity-35"
        >
          {action ===
          "delete" ? (
            <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />
          ) : (
            <Trash2 aria-hidden className="h-4 w-4" />
          )}

          {action ===
          "delete"
            ? t(
                "actions.deleting",
              )
            : t(
                "actions.delete",
              )}
        </HoldToConfirm>
      </div>

      <Toggle
        className="mt-3 max-w-xs"
        checked={currentActive}
        disabled={
          action !== null
        }
        onCheckedChange={() => {
          void updateStatus()
        }}
        label={
          <span className="inline-flex items-center gap-2 text-xs">
            {action === "status" && (
              <LoaderCircle aria-hidden className="h-3.5 w-3.5 animate-spin text-lime" />
            )}
            {currentActive
              ? t(
                  "actions.deactivate",
                )
              : t(
                  "actions.activate",
                )}
          </span>
        }
        description={
          <span className="text-xs">
            {t(`statuses.${currentActive ? "active" : "inactive"}`)}
          </span>
        }
      />

      {eventCount === 0 && (
        <p className="mt-3 text-xs leading-5 text-muted">
          {ui("deleteHint", { name: venueName })}
        </p>
      )}

      {eventCount > 0 && (
        <p className="mt-3 text-xs leading-5 text-white/70">
          {t(
            "actions.linkedEvents",
            {
              count:
                eventCount,
            },
          )}
        </p>
      )}

      {errorCode && (
        <p
          role="alert"
          className="mt-3 text-xs text-danger"
        >
          {t.has(
            `errors.${errorCode}`,
          )
            ? t(
                `errors.${errorCode}`,
              )
            : t(
                "errors.generic",
              )}
        </p>
      )}
    </div>
  )
}