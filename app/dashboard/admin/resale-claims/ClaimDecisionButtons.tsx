"use client"

import {
  useRouter,
} from "next/navigation"
import { useTranslations } from "next-intl"
import {
  useState,
} from "react"

import { HoldToConfirm } from "@/components/motion"

export function ClaimDecisionButtons({
  orderId,
}: {
  orderId: string
}) {
  const t = useTranslations("UiDashboard.claimDecision")
  const router =
    useRouter()

  const [
    note,
    setNote,
  ] = useState("")

  const [
    busy,
    setBusy,
  ] = useState(false)

  const [
    error,
    setError,
  ] = useState<string | null>(
    null,
  )

  async function decide(
    decision:
      | "refund_buyer"
      | "pay_seller",
  ) {
    if (busy) return
    setBusy(true)
    setError(null)

    try {
      const response =
        await fetch(
          `/api/admin/external-resale-claims/${orderId}`,
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body:
              JSON.stringify({
                decision,
                note:
                  note || undefined,
              }),
          },
        )

      if (!response.ok) {
        setError(
          t("error"),
        )
        return
      }

      router.refresh()
    } catch {
      setError(t("error"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4 border-t border-line pt-5">
      <label className="block text-sm font-semibold text-white">
        {t("noteLabel")}
        <input
          value={note}
          maxLength={1000}
          onChange={event =>
            setNote(
              event.target.value,
            )
          }
          className="tt-field mt-2"
        />
      </label>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <HoldToConfirm
          tone="lime"
          variant="primary"
          disabled={busy}
          onConfirm={() =>
            void decide(
              "pay_seller",
            )
          }
        >
          {t("paySeller")}
        </HoldToConfirm>

        <HoldToConfirm
          tone="danger"
          disabled={busy}
          onConfirm={() =>
            void decide(
              "refund_buyer",
            )
          }
        >
          {t("refundBuyer")}
        </HoldToConfirm>
      </div>

      <p className="text-sm text-muted" aria-live="polite">
        {busy ? t("saving") : t("holdHint")}
      </p>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
