"use client"

import {
  Check,
  LoaderCircle,
  RotateCcw,
  X,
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

import { HoldToConfirm } from "@/components/motion"

interface EarlyPayoutReviewControlsProps {
  requestId: string
  status: string
}

export function EarlyPayoutReviewControls({
  requestId,
  status,
}: EarlyPayoutReviewControlsProps) {
  const router =
    useRouter()

  const t =
    useTranslations(
      "EarlyPayoutReviewControls",
    )
  const ui =
    useTranslations(
      "UiDashboard.common",
    )

  const [
    note,
    setNote,
  ] = useState("")

  const [
    loadingDecision,
    setLoadingDecision,
  ] = useState<
    | "approved"
    | "rejected"
    | null
  >(null)

  const [
    error,
    setError,
  ] = useState<
    string | null
  >(null)

  async function review(
    decision:
      | "approved"
      | "rejected",
  ) {
    if (loadingDecision) {
      return
    }

    setLoadingDecision(
      decision,
    )
    setError(null)

    try {
      const response =
        await fetch(
          `/api/admin/early-payouts/${requestId}/review`,
          {
            method:
              "PATCH",
            headers: {
              "Content-Type":
                "application/json",
            },
            body:
              JSON.stringify({
                decision,
                ...(note.trim()
                  ? {
                      note:
                        note.trim(),
                    }
                  : {}),
              }),
          },
        )

      const result =
        await response.json()

      if (!response.ok) {
        throw new Error(
          result.error?.code ??
            result.error ??
            "early_payout_review_failed",
        )
      }

      router.refresh()
    } catch (reviewError) {
      console.error(
        "Early payout review failed:",
        reviewError,
      )

      setError(
        t("error"),
      )
    } finally {
      setLoadingDecision(
        null,
      )
    }
  }

  const canReview =
    status ===
    "requested"

  const canRetry =
    status ===
    "processing"

  if (
    !canReview &&
    !canRetry
  ) {
    return null
  }

  return (
    <div className="border-t border-line pt-5">
      <label
        htmlFor={`early-payout-note-${requestId}`}
        className="block text-sm font-semibold text-white"
      >
        {t("note")}
      </label>

      <textarea
        id={`early-payout-note-${requestId}`}
        value={note}
        maxLength={1000}
        rows={2}
        onChange={(event) =>
          setNote(
            event.target.value,
          )
        }
        className="tt-field mt-2 resize-none"
      />

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <HoldToConfirm
          tone="lime"
          variant="primary"
          disabled={
            loadingDecision !==
            null
          }
          onConfirm={() =>
            review(
              "approved",
            )
          }
          className="gap-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loadingDecision ===
          "approved" ? (
            <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />
          ) : canRetry ? (
            <RotateCcw aria-hidden className="h-4 w-4" />
          ) : (
            <Check aria-hidden className="h-4 w-4" />
          )}

          {canRetry
            ? t("retry")
            : t("approve")}
        </HoldToConfirm>

        {canReview && (
          <HoldToConfirm
            tone="danger"
            disabled={
              loadingDecision !==
              null
            }
            onConfirm={() =>
              review(
                "rejected",
              )
            }
            className="gap-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loadingDecision ===
            "rejected" ? (
              <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />
            ) : (
              <X aria-hidden className="h-4 w-4" />
            )}

            {t("reject")}
          </HoldToConfirm>
        )}
      </div>
      <p className="mt-3 text-sm text-muted" aria-live="polite">
        {loadingDecision ? ui("saving") : ui("holdHint")}
      </p>

      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  )
}