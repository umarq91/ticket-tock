"use client"

import {
  CircleMinus,
  CirclePlus,
  LoaderCircle,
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

import { Collapse, HoldToConfirm } from "@/components/motion"

import {
  COMMERCE_CURRENCIES,
  type CommerceCurrency,
} from "@/types/commerce"

interface PromoterAdjustmentFormProps {
  userId: string
}

function toSmallestUnit(
  value: string,
  currency:
    CommerceCurrency,
) {
  const normalized =
    value.trim()

  if (
    !/^\d+(\.\d{1,2})?$/.test(
      normalized,
    )
  ) {
    return null
  }

  const [
    whole,
    fraction = "",
  ] = normalized.split(".")

  if (
    currency === "CLP"
  ) {
    if (fraction) {
      return null
    }

    const amount =
      Number(whole)

    return Number.isSafeInteger(
      amount,
    ) && amount > 0
      ? amount
      : null
  }

  const amount =
    Number(whole) *
      100 +
    Number(
      fraction.padEnd(
        2,
        "0",
      ),
    )

  return Number.isSafeInteger(
    amount,
  ) && amount > 0
    ? amount
    : null
}

export function PromoterAdjustmentForm({
  userId,
}: PromoterAdjustmentFormProps) {
  const t =
    useTranslations(
      "PromoterAdjustmentForm",
    )

  const router =
    useRouter()

  const [
    open,
    setOpen,
  ] = useState(false)

  const [
    direction,
    setDirection,
  ] = useState<
    "credit" | "debit"
  >("debit")

  const [
    currency,
    setCurrency,
  ] = useState<
    CommerceCurrency
  >("GBP")

  const [
    amount,
    setAmount,
  ] = useState("")

  const [
    reason,
    setReason,
  ] = useState("")

  const [
    loading,
    setLoading,
  ] = useState(false)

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

  async function submitAdjustment() {
    if (loading) {
      return
    }

    const smallestUnitAmount =
      toSmallestUnit(
        amount,
        currency,
      )

    if (
      !smallestUnitAmount
    ) {
      setError(
        t("invalidAmount"),
      )

      return
    }

    if (
      reason.trim().length <
      5
    ) {
      setError(
        t("reasonRequired"),
      )

      return
    }

    const confirmed =
      window.confirm(
        t("confirmation", {
          direction:
            t(
              `directions.${direction}`,
            ),

          amount,

          currency,
        }),
      )

    if (!confirmed) {
      return
    }

    setLoading(true)
    setError(null)
    setSuccess(null)

    try {
      const response =
        await fetch(
          `/api/admin/promoters/${userId}/adjustments`,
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

                direction,

                amount:
                  smallestUnitAmount,

                reason:
                  reason.trim(),

                idempotencyKey:
                  crypto.randomUUID(),
              }),
          },
        )

      const result =
        await response.json()

      if (!response.ok) {
        throw new Error(
          result.error?.code ??
          result.error ??
          "manual_adjustment_failed",
        )
      }

      setAmount("")
      setReason("")

      setSuccess(
        t("success"),
      )

      router.refresh()
    } catch (adjustmentError) {
      console.error(
        "Promoter adjustment failed:",
        adjustmentError,
      )

      setError(
        t("error"),
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <div className="border-t border-line pt-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() =>
          setOpen(value => !value)
        }
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-white underline underline-offset-4"
      >
        <CircleMinus aria-hidden className="h-4 w-4" />
        {open ? t("close") : t("open")}
      </button>
      </div>
      <Collapse open={open}>
    <div>
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="font-bold text-white">
            {t("title")}
          </h3>

          <p className="mt-1 text-sm leading-6 text-white/75">
            {t("description")}
          </p>
        </div>

      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <div>
          <label
            htmlFor={`adjustment-direction-${userId}`}
            className="text-sm font-semibold text-white/85"
          >
            {t("direction")}
          </label>

          <select
            id={`adjustment-direction-${userId}`}
            value={direction}
            onChange={(event) =>
              setDirection(
                event.target
                  .value as
                  | "credit"
                  | "debit",
              )
            }
            className="tt-field mt-2"
          >
            <option value="debit">
              {t(
                "directions.debit",
              )}
            </option>

            <option value="credit">
              {t(
                "directions.credit",
              )}
            </option>
          </select>
        </div>

        <div>
          <label
            htmlFor={`adjustment-currency-${userId}`}
            className="text-sm font-semibold text-white/85"
          >
            {t("currency")}
          </label>

          <select
            id={`adjustment-currency-${userId}`}
            value={currency}
            onChange={(event) =>
              setCurrency(
                event.target
                  .value as
                  CommerceCurrency,
              )
            }
            className="tt-field mt-2"
          >
            {COMMERCE_CURRENCIES.map(
              (option) => (
                <option
                  key={option}
                  value={option}
                >
                  {option}
                </option>
              ),
            )}
          </select>
        </div>

        <div>
          <label
            htmlFor={`adjustment-amount-${userId}`}
            className="text-sm font-semibold text-white/85"
          >
            {t("amount")}
          </label>

          <input
            id={`adjustment-amount-${userId}`}
            type="text"
            inputMode={
              currency === "CLP"
                ? "numeric"
                : "decimal"
            }
            value={amount}
            onChange={(event) =>
              setAmount(
                event.target.value,
              )
            }
            placeholder={
              currency === "CLP"
                ? "400"
                : "400.00"
            }
            className="tt-field mt-2"
          />
        </div>
      </div>

      <div className="mt-4">
        <label
          htmlFor={`adjustment-reason-${userId}`}
          className="text-sm font-semibold text-white/85"
        >
          {t("reason")}
        </label>

        <textarea
          id={`adjustment-reason-${userId}`}
          rows={3}
          maxLength={1000}
          value={reason}
          onChange={(event) =>
            setReason(
              event.target.value,
            )
          }
          placeholder={t(
            "reasonPlaceholder",
          )}
          className="tt-field mt-2 leading-6"
        />
      </div>

      <HoldToConfirm
        tone={direction === "credit" ? "lime" : "danger"}
        variant={direction === "credit" ? "primary" : "secondary"}
        disabled={loading}
        onConfirm={
          submitAdjustment
        }
        className="mt-4 gap-2 disabled:opacity-50"
      >
        {loading ? (
          <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />
        ) : direction ===
          "credit" ? (
          <CirclePlus aria-hidden className="h-4 w-4" />
        ) : (
          <CircleMinus aria-hidden className="h-4 w-4" />
        )}

        {direction === "credit"
          ? t("applyCredit")
          : t("applyDebit")}
      </HoldToConfirm>

      {error && (
        <p
          role="alert"
          className="mt-3 text-sm text-danger"
        >
          {error}
        </p>
      )}

      {success && (
        <p className="mt-3 text-sm text-lime">
          {success}
        </p>
      )}
    </div>
      </Collapse>
    </>
  )
}
