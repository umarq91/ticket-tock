"use client"

import {
  Check,
  LoaderCircle,
  X,
} from "lucide-react"
import {
  useRouter,
} from "next/navigation"
import {
  useState,
} from "react"
import {
  useFormatter,
  useTranslations,
} from "next-intl"

import {
  toMajorUnits,
} from "@/lib/pricing/currencyUnits"
import { creditShareOfRefund } from "@/lib/pricing/tockCreditRules"
import { HoldToConfirm, Toggle } from "@/components/motion"

interface RefundReviewControlsProps {
  refundId: string
  currency: string

  normalRefundAmount:
  number

  maximumServiceFeeRefund:
  number

  // Set when this refund was approved and then failed: it can be tried again,
  // starting from the earlier decision, but no longer rejected.
  retry?: {
    includeServiceFee: boolean
    reviewNote: string
  } | null

  // Set when the order was paid partly with TockCredit
  // (refundCreditContexts): the refund is split between credit and card.
  tockCredit?: {
    orderTotal: number
    creditApplied: number
    creditAlreadyReturned: number
    amountAlreadyRefunded: number
  } | null
}

export function RefundReviewControls({
  refundId,
  currency,
  normalRefundAmount,
  maximumServiceFeeRefund,
  retry = null,
  tockCredit = null,
}: RefundReviewControlsProps) {
  const t =
    useTranslations(
      "RefundReviewControls",
    )

  const ui =
    useTranslations(
      "UiDashboard.common",
    )

  const refundsUi =
    useTranslations(
      "UiDashboard.refunds",
    )

  const format =
    useFormatter()

  const router =
    useRouter()

  const [
    includeServiceFee,
    setIncludeServiceFee,
  ] = useState(
    maximumServiceFeeRefund >
    0 &&
    (retry?.includeServiceFee ?? true),
  )

  const [
    reviewNote,
    setReviewNote,
  ] = useState(
    retry?.reviewNote ?? "",
  )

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

  function formatAmount(
    amount: number,
  ) {
    return format.number(
      toMajorUnits(
        amount,
        currency,
      ),
      {
        style: "currency",
        currencyDisplay: "code",
        currency,
      },
    )
  }

  const approvedAmount =
    normalRefundAmount +
    (
      includeServiceFee
        ? maximumServiceFeeRefund
        : 0
    )

  // Same rule the server uses on approval (splitRefund).
  const creditBack =
    tockCredit
      ? creditShareOfRefund({
        ...tockCredit,
        refundAmount:
          approvedAmount,
      })
      : 0

  async function reviewRefund(
    decision:
      | "approved"
      | "rejected",
  ) {
    if (loadingDecision) {
      return
    }

    if (
      decision ===
      "rejected" &&
      !reviewNote.trim()
    ) {
      setError(
        t(
          "rejectionReasonRequired",
        ),
      )

      return
    }

    setLoadingDecision(
      decision,
    )

    setError(null)

    try {
      const response =
        await fetch(
          `/api/admin/refunds/${refundId}/review`,
          {
            method:
              "PATCH",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              decision,

              includeServiceFee:
                decision ===
                  "approved"
                  ? includeServiceFee
                  : false,

              reviewNote:
                reviewNote.trim(),
            }),
          },
        )

      const result =
        await response.json()

      if (!response.ok) {
        throw new Error(
          result.error?.code ??
          result.error ??
          "refund_review_failed",
        )
      }

      router.refresh()
    } catch (reviewError) {
      console.error(
        "Refund review failed:",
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

  return (
    <div className="border-t border-line pt-5">
      <div className="rounded-md border border-warning/40 p-4">
        <Toggle
          checked={
            includeServiceFee
          }
          disabled={
            maximumServiceFeeRefund <=
            0
          }
          onCheckedChange={
            setIncludeServiceFee
          }
          label={t(
            "includeServiceFee",
            {
              amount:
                formatAmount(
                  maximumServiceFeeRefund,
                ),
            },
          )}
          description={
            <span className="text-sm leading-6 text-muted">
              {t(
                "includeServiceFeeWarning",
              )}
            </span>
          }
        />
      </div>

      <div className="mt-4 rounded-md border border-line bg-background p-4">
        <div className="flex justify-between gap-4 text-sm">
          <span className="text-white/80">
            {t(
              "normalRefund",
            )}
          </span>

          <span className="tt-mono font-semibold tabular-nums text-white/70">
            {formatAmount(
              normalRefundAmount,
            )}
          </span>
        </div>

        <div className="mt-3 flex justify-between gap-4 border-t border-line pt-3">
          <span className="font-bold text-white">
            {t(
              "approvedTotal",
            )}
          </span>

          <span className="tt-mono text-lg font-bold tabular-nums text-lime">
            {formatAmount(
              approvedAmount,
            )}
          </span>
        </div>

        {creditBack > 0 && (
          <>
            <div className="mt-2 flex justify-between gap-4 text-white/78">
              <span>
                {t("backAsTockCredit")}
              </span>

              <span className="font-semibold text-lime">
                {formatAmount(
                  creditBack,
                )}
              </span>
            </div>

            <div className="mt-1 flex justify-between gap-4 text-white/78">
              <span>
                {t("backToCard")}
              </span>

              <span className="font-semibold text-white">
                {formatAmount(
                  approvedAmount -
                    creditBack,
                )}
              </span>
            </div>
          </>
        )}
      </div>

      <label
        htmlFor={`refund-note-${refundId}`}
        className="mt-5 block text-sm font-semibold text-white"
      >
        {t("reviewNote")}
      </label>

      <textarea
        id={`refund-note-${refundId}`}
        rows={2}
        maxLength={2000}
        value={reviewNote}
        onChange={(event) =>
          setReviewNote(
            event.target.value,
          )
        }
        placeholder={
          t(
            "reviewNotePlaceholder",
          )
        }
        className="tt-field mt-2 leading-6"
      />

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <HoldToConfirm
          tone="lime"
          variant="primary"
          disabled={
            loadingDecision !==
            null
          }
          onConfirm={() =>
            reviewRefund(
              "approved",
            )
          }
          className="gap-2 disabled:opacity-50"
        >
          {loadingDecision ===
            "approved" ? (
            <LoaderCircle aria-hidden className="mr-2 inline h-4 w-4 animate-spin" />
          ) : (
            <Check aria-hidden className="mr-2 inline h-4 w-4" />
          )}

          {retry
            ? refundsUi("retry")
            : t("approve")}
        </HoldToConfirm>

        {!retry && (
          <HoldToConfirm
            tone="danger"
            disabled={
              loadingDecision !==
              null
            }
            onConfirm={() =>
              reviewRefund(
                "rejected",
              )
            }
            className="gap-2 disabled:opacity-50"
          >
            {loadingDecision ===
              "rejected" ? (
              <LoaderCircle aria-hidden className="mr-2 inline h-4 w-4 animate-spin" />
            ) : (
              <X aria-hidden className="mr-2 inline h-4 w-4" />
            )}

            {t("reject")}
          </HoldToConfirm>
        )}
      </div>
      <p className="mt-3 text-sm text-muted" aria-live="polite">
        {loadingDecision ? ui("saving") : <>{refundsUi("approveStarts")} {ui("holdHint")}</>}
      </p>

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