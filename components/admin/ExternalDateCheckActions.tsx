// components/admin/ExternalDateCheckActions.tsx
//
// Admin TockTrade, "Dates to check": keep the seller's start time, or use
// the time of the event we know. Either way the listing's payouts are
// released to the normal 5-day rule.

"use client"

import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState } from "react"

import { ProgressButton } from "@/components/motion"

export function ExternalDateCheckActions({
  listingId,
  referenceLabel,
}: {
  listingId: string
  // The known start time, formatted; null if there's none to switch to.
  referenceLabel: string | null
}) {
  const t = useTranslations("AdminTockTrade.dateCheck")
  const router = useRouter()
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState(false)

  async function decide(decision: "keep_seller_time" | "use_reference_time") {
    if (pending) return

    setPending(decision)
    setError(false)

    try {
      const response = await fetch(`/api/admin/external-resale-listings/${listingId}/date-check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      })

      if (!response.ok) {
        setError(true)
        return
      }

      router.refresh()
    } catch {
      setError(true)
    } finally {
      setPending(null)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {referenceLabel && (
        <ProgressButton
          type="button"
          onClick={() => decide("use_reference_time")}
          disabled={pending !== null}
          state={pending === "use_reference_time" ? "loading" : "idle"}
          className="disabled:opacity-60"
        >
          {t("useReference", { date: referenceLabel })}
        </ProgressButton>
      )}
      <ProgressButton
        type="button"
        variant="secondary"
        onClick={() => decide("keep_seller_time")}
        disabled={pending !== null}
        state={pending === "keep_seller_time" ? "loading" : "idle"}
        className="disabled:opacity-60"
      >
        {t("keepSeller")}
      </ProgressButton>
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {t("error")}
        </p>
      )}
    </div>
  )
}
