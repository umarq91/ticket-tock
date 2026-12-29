"use client"

import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState } from "react"

import { Collapse, HoldToConfirm } from "@/components/motion"

const KNOWN_ERRORS = [
  "listing_already_sold",
  "listing_not_on_sale",
  "checkout_in_progress",
  "listing_changed",
]

export function ExternalResaleUnpublishAction({ listingId }: { listingId: string }) {
  const t = useTranslations("AdminTockTrade.takedown")
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function takeDown() {
    setBusy(true)
    setError(null)
    try {
      const response = await fetch(`/api/admin/external-resale-listings/${listingId}/unpublish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      })
      if (!response.ok) {
        const data = await response.json().catch(() => null)
        setError(KNOWN_ERRORS.includes(data?.error) ? data.error : "failed")
        return
      }
      setOpen(false)
      router.refresh()
    } catch {
      setError("failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => { setOpen(value => !value); setError(null) }}
        disabled={busy}
        className={`inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 disabled:opacity-40 ${open ? "text-white" : "text-danger"}`}
      >
        {open ? t("cancel") : t("open")}
      </button>
      <Collapse open={open}>
        <div className="mt-2 w-60 space-y-2">
          <label className="block text-xs font-semibold text-white/90">
            {t("reason")}
            <textarea
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={1000}
              className="tt-field mt-1 block !text-sm"
            />
          </label>
          <HoldToConfirm
            tone="danger"
            onConfirm={() => void takeDown()}
            disabled={busy || reason.trim().length < 3}
            className="w-full disabled:opacity-40"
          >
            {t("confirm")}
          </HoldToConfirm>
          {error && <p role="alert" className="text-xs font-semibold text-danger">{t(`errors.${error}`)}</p>}
        </div>
      </Collapse>
    </div>
  )
}
