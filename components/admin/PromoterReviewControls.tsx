"use client"

import {
  Check,
  LoaderCircle,
  Save,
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

import { HoldToConfirm, ProgressButton } from "@/components/motion"

interface PromoterReviewControlsProps {
  userId: string

  currentStatus:
  | "pending"
  | "approved"
  | "rejected"

  customerServiceFeeRateBps:
  number

  platformCommissionRateBps:
  number
}

export function PromoterReviewControls({
  userId,
  currentStatus,
  customerServiceFeeRateBps,
  platformCommissionRateBps,
}: PromoterReviewControlsProps) {
  const router =
    useRouter()

  const t =
    useTranslations(
      "PromoterReviewControls",
    )

  const [
    loadingAction,
    setLoadingAction,
  ] = useState<
    | "fees"
    | "approved"
    | "rejected"
    | null
  >(null)

  const [
    customerServiceFee,
    setCustomerServiceFee,
  ] = useState(
    String(
      customerServiceFeeRateBps /
      100,
    ),
  )

  const [
    platformCommission,
    setPlatformCommission,
  ] = useState(
    String(
      platformCommissionRateBps /
      100,
    ),
  )

  const [
    error,
    setError,
  ] = useState<string | null>(
    null,
  )

  async function updatePromoter(
    decision?:
      | "approved"
      | "rejected",
  ) {
    if (loadingAction) {
      return
    }

    const customerFeePercentage =
      Number(
        customerServiceFee,
      )

    const commissionPercentage =
      Number(
        platformCommission,
      )

    if (
      !Number.isFinite(
        customerFeePercentage,
      ) ||
      !Number.isFinite(
        commissionPercentage,
      ) ||
      customerFeePercentage < 0 ||
      customerFeePercentage > 100 ||
      commissionPercentage < 0 ||
      commissionPercentage > 100
    ) {
      setError(
        t("invalidFees"),
      )

      return
    }

    const action =
      decision ?? "fees"

    setLoadingAction(action)
    setError(null)

    try {
      const response =
        await fetch(
          `/api/admin/promoters/${userId}/review`,
          {
            method: "PATCH",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              ...(decision
                ? {
                  decision,
                }
                : {}),

              customerServiceFeeRateBps:
                Math.round(
                  customerFeePercentage *
                  100,
                ),

              platformCommissionRateBps:
                Math.round(
                  commissionPercentage *
                  100,
                ),
            }),
          },
        )

      const result =
        await response.json()

      if (!response.ok) {
        throw new Error(
          result.error?.code ??
          result.error ??
          result.code ??
          "review_failed",
        )
      }

      router.refresh()
    } catch (reviewError) {
      console.error(
        "Promoter update failed:",
        reviewError,
      )

      setError(
        t("error"),
      )
    } finally {
      setLoadingAction(null)
    }
  }

  return (
    <div>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor={`customer-fee-${userId}`}
            className="text-sm font-semibold text-white/85"
          >
            {t(
              "customerServiceFee",
            )}
          </label>

          <div className="relative mt-2">
            <input
              id={`customer-fee-${userId}`}
              type="number"
              min={0}
              max={100}
              step={0.01}
              value={
                customerServiceFee
              }
              onChange={(event) =>
                setCustomerServiceFee(
                  event.target.value,
                )
              }
              className="tt-field tt-mono !pr-9 font-bold tabular-nums"
            />

            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-bold text-lime">
              %
            </span>
          </div>
        </div>

        <div>
          <label
            htmlFor={`commission-${userId}`}
            className="text-sm font-semibold text-white/85"
          >
            {t(
              "platformCommission",
            )}
          </label>

          <div className="relative mt-2">
            <input
              id={`commission-${userId}`}
              type="number"
              min={0}
              max={100}
              step={0.01}
              value={
                platformCommission
              }
              onChange={(event) =>
                setPlatformCommission(
                  event.target.value,
                )
              }
              className="tt-field tt-mono !pr-9 font-bold tabular-nums"
            />

            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-bold text-lime">
              %
            </span>
          </div>
        </div>
      </div>

      <ProgressButton
        type="button"
        variant="secondary"
        disabled={
          loadingAction !== null
        }
        state={loadingAction === "fees" ? "loading" : "idle"}
        onClick={() =>
          updatePromoter()
        }
        className="mb-3 disabled:opacity-50"
      >
        <Save aria-hidden className="h-4 w-4" />
        {t("saveFees")}
      </ProgressButton>
      <div className="flex flex-col gap-3 sm:flex-row">
        {currentStatus !==
          "approved" && (
            <ProgressButton
              type="button"
              disabled={
                loadingAction !==
                null
              }
              state={loadingAction === "approved" ? "loading" : "idle"}
              onClick={() =>
                updatePromoter(
                  "approved",
                )
              }
              className="disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Check aria-hidden className="h-4 w-4" />
              {t("approve")}
            </ProgressButton>
          )}

        {currentStatus !==
          "rejected" && (
            <HoldToConfirm
              tone="danger"
              disabled={
                loadingAction !==
                null
              }
              onConfirm={() =>
                updatePromoter(
                  "rejected",
                )
              }
              className="gap-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loadingAction ===
                "rejected" ? (
                <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />
              ) : (
                <X aria-hidden className="h-4 w-4" />
              )}

              {t("reject")}
            </HoldToConfirm>
          )}
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  )
}