"use client"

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

import { ProgressButton } from "@/components/motion"

interface FinancialActionsProps {
  currency: string
  // An early payout request already waiting for review, if any.
  openEarlyPayout?: {
    amount: number
    requestedAt: string
  } | null
  recoveryBalance: number
  earlyPayoutMaximum: number
}

interface ActionResult {
  ok: boolean
  data?: {
    checkoutUrl?:
      string
  }
  error?: {
    code?:
      string
  }
}

const ZERO_DECIMAL_CURRENCIES =
  new Set([
    "CLP",
    "JPY",
    "KRW",
  ])

export function FinancialActions({
  currency,
  openEarlyPayout = null,
  recoveryBalance,
  earlyPayoutMaximum,
}: FinancialActionsProps) {
  const router =
    useRouter()

  const t =
    useTranslations(
      "FinancialDashboard",
    )

  const format =
    useFormatter()

  const [
    loadingAction,
    setLoadingAction,
  ] = useState<
    | "repayment"
    | "early_payout"
    | null
  >(null)

  const [
    error,
    setError,
  ] = useState<
    string | null
  >(null)

  const [
    success,
    setSuccess,
  ] = useState<
    string | null
  >(null)

  function formatMoney(
    amount: number,
  ) {
    const majorUnits =
      ZERO_DECIMAL_CURRENCIES.has(
        currency.toUpperCase(),
      )
        ? amount
        : amount / 100

    return format.number(
      majorUnits,
      {
        style:
          "currency",
        currencyDisplay:
          "code",
        currency,
        maximumFractionDigits:
          currency === "CLP"
            ? 0
            : 2,
      },
    )
  }

  async function beginRepayment() {
    if (loadingAction) {
      return
    }

    setLoadingAction(
      "repayment",
    )
    setError(null)
    setSuccess(null)

    try {
      const response =
        await fetch(
          "/api/promoter/finance/repay",
          {
            method:
              "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body:
              JSON.stringify({
                currency,
              }),
          },
        )

      const result =
        await response.json() as
          ActionResult

      const checkoutUrl =
        result.data
          ?.checkoutUrl

      if (
        !response.ok ||
        !result.ok ||
        !checkoutUrl
      ) {
        throw new Error(
          result.error?.code ??
            "repayment_checkout_failed",
        )
      }

      window.location.assign(
        checkoutUrl,
      )
    } catch (repaymentError) {
      console.error(
        "Balance repayment failed:",
        repaymentError,
      )

      setError(
        t(
          "actions.repaymentError",
        ),
      )

      setLoadingAction(null)
    }
  }

  async function requestEarlyPayout() {
    if (loadingAction) {
      return
    }

    setLoadingAction(
      "early_payout",
    )
    setError(null)
    setSuccess(null)

    try {
      const response =
        await fetch(
          "/api/promoter/finance/early-payout",
          {
            method:
              "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body:
              JSON.stringify({
                currency,
              }),
          },
        )

      const result =
        await response.json() as
          ActionResult

      if (
        !response.ok ||
        !result.ok
      ) {
        throw new Error(
          result.error?.code ??
            "early_payout_request_failed",
        )
      }

      setSuccess(
        t(
          "actions.earlyPayoutRequested",
        ),
      )

      router.refresh()
    } catch (payoutError) {
      console.error(
        "Early payout request failed:",
        payoutError,
      )

      const code =
        payoutError instanceof Error
          ? payoutError.message
          : ""

      setError(
        code ===
          "early_payout_already_requested"
          ? t(
            "actions.earlyPayoutAlreadyRequested",
          )
          : code ===
            "no_pending_balance" ||
            code ===
            "no_early_payout_available"
            ? t(
              "actions.earlyPayoutNothingToPay",
            )
            : t(
              "actions.earlyPayoutError",
            ),
      )
    } finally {
      setLoadingAction(null)
    }
  }

  if (
    recoveryBalance <= 0 &&
    earlyPayoutMaximum <= 0 &&
    !openEarlyPayout
  ) {
    return null
  }

  return (
    <div className="space-y-4">
      {recoveryBalance > 0 && (
        <div className="tt-card flex flex-col gap-5 !border-danger/50 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="tt-chip" data-tone="danger">
              <span aria-hidden className="tt-dot" />{t("actions.outstandingTitle")}
            </p>
            <p className="tt-stat-value mt-3 text-2xl text-white">{formatMoney(recoveryBalance)}</p>
            <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
              {t("actions.outstandingDescription", { amount: formatMoney(recoveryBalance) })}
            </p>
          </div>
          <ProgressButton
            type="button"
            disabled={loadingAction !== null}
            state={loadingAction === "repayment" ? "loading" : "idle"}
            onClick={beginRepayment}
            className="shrink-0"
          >
            {t("actions.payOutstanding")}
          </ProgressButton>
        </div>
      )}

      {openEarlyPayout ? (
        <div className="tt-card p-5">
          <p className="tt-chip" data-tone="warning">
            <span aria-hidden className="tt-dot" data-live="true" />{t("actions.earlyPayoutPendingTitle")}
          </p>
          <p className="tt-stat-value mt-3 text-2xl text-white">{formatMoney(openEarlyPayout.amount)}</p>
          <p className="mt-2 text-sm leading-6 text-muted">
            {t("actions.earlyPayoutPendingDescription", {
              date: format.dateTime(new Date(openEarlyPayout.requestedAt), { dateStyle: "medium", timeStyle: "short" }),
            })}
          </p>
        </div>
      ) : earlyPayoutMaximum > 0 && (
        <div className="tt-card flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 max-w-xl text-sm leading-6 text-muted">
            {t("actions.earlyPayoutDescription", { amount: formatMoney(earlyPayoutMaximum) })}
          </p>
          <ProgressButton
            type="button"
            variant={recoveryBalance > 0 ? "secondary" : "primary"}
            disabled={loadingAction !== null}
            state={loadingAction === "early_payout" ? "loading" : "idle"}
            onClick={requestEarlyPayout}
            className="shrink-0"
          >
            {t("actions.requestEarlyPayout")}
          </ProgressButton>
        </div>
      )}

      {(error || success) && (
        <p role={error ? "alert" : "status"} className={`text-sm ${error ? "text-danger" : "text-lime"}`}>
          {error ?? success}
        </p>
      )}
    </div>
  )
}
