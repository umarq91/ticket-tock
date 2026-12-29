"use client"

import {
  useState,
} from "react"
import {
  Check,
  LoaderCircle,
  X,
} from "lucide-react"
import {
  useTranslations,
} from "next-intl"
import {
  useRouter,
} from "next/navigation"

import { HoldToConfirm, ProgressButton } from "@/components/motion"

interface EventReviewControlsProps {
  eventId: string
}

export function EventReviewControls({
  eventId,
}: EventReviewControlsProps) {
  const t =
    useTranslations(
      "AdminEventReview",
    )

  const ui =
    useTranslations(
      "UiDashboard.eventReview",
    )

  const router =
    useRouter()

  const [
    reason,
    setReason,
  ] = useState("")

  const [
    submitting,
    setSubmitting,
  ] = useState<
    | "approve"
    | "reject"
    | null
  >(null)

  const [
    error,
    setError,
  ] = useState<string | null>(
    null,
  )

  async function review(
    decision:
      | "approve"
      | "reject",
  ) {
    if (
      decision ===
        "reject" &&
      reason.trim().length <
        10
    ) {
      setError(
        t(
          "errors.reasonRequired",
        ),
      )

      return
    }

    setSubmitting(
      decision,
    )

    setError(null)

    try {
      const response =
        await fetch(
          `/api/admin/events/${eventId}/review`,
          {
            method:
              "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify(
              decision ===
                "approve"
                ? {
                    decision,
                  }
                : {
                    decision,
                    reason:
                      reason.trim(),
                  },
            ),
          },
        )

      const result =
        await response.json()

      if (!response.ok) {
        const errorKey =
          `errors.${result.error}`

        setError(
          t.has(errorKey)
            ? t(errorKey)
            : t(
                "errors.generic",
              ),
        )

        return
      }

      router.push(
        "/dashboard/admin/events",
      )

      router.refresh()
    } catch {
      setError(
        t(
          "errors.network",
        ),
      )
    } finally {
      setSubmitting(
        null,
      )
    }
  }

  return (
    <div className="tt-card p-6">
      <h2 className="text-xl font-bold text-white">
        {t("title")}
      </h2>

      <p className="mt-2 text-sm leading-6 text-white/80">
        {t(
          "decisionDescription",
        )}
      </p>

      <label className="mt-6 block">
        <span className="text-sm font-semibold text-white">
          {t(
            "rejectionReason",
          )}
        </span>

        <span className="ml-2 text-sm text-white/75">
          {t(
            "requiredForRejection",
          )}
        </span>

        <textarea
          value={reason}
          onChange={(event) =>
            setReason(
              event.target.value,
            )
          }
          maxLength={2000}
          rows={3}
          placeholder={t(
            "reasonPlaceholder",
          )}
          className="tt-field mt-3 resize-none"
        />
        <span
          className={`mt-1.5 block text-xs tabular-nums ${reason.trim().length >= 10 ? "text-lime" : "text-muted"}`}
        >
          {ui("reasonCount", { count: reason.trim().length, min: 10 })}
        </span>
      </label>

      <div className="mt-6 flex flex-col gap-3">
        <ProgressButton
          type="button"
          disabled={
            submitting !==
            null
          }
          state={submitting === "approve" ? "loading" : "idle"}
          loadingLabel={t("approving")}
          onClick={() =>
            review(
              "approve",
            )
          }
          className="w-full disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Check aria-hidden className="h-4 w-4" />
          {t("approve")}
        </ProgressButton>

        <HoldToConfirm
          tone="danger"
          disabled={
            submitting !==
            null
          }
          holdingLabel={ui("holdToReject")}
          onConfirm={() =>
            review(
              "reject",
            )
          }
          className="w-full gap-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ===
          "reject" ? (
            <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />
          ) : (
            <X aria-hidden className="h-4 w-4" />
          )}

          {submitting ===
          "reject"
            ? t(
                "rejecting",
              )
            : t(
                "reject",
              )}
        </HoldToConfirm>
        <p className="text-center text-xs text-muted">{ui("rejectHint")}</p>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-4 text-sm text-danger"
        >
          {error}
        </p>
      )}
    </div>
  )
}