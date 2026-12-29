"use client"

import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState } from "react"

import { HoldToConfirm, ProgressButton } from "@/components/motion"

export function ExternalTransferReviewActions({ orderId, evidenceAt }: { orderId: string; evidenceAt: string }) {
  const t = useTranslations("UiDashboard.transferReview")
  const router = useRouter()
  const [note, setNote] = useState("")
  const [matched, setMatched] = useState(false)
  const [busy, setBusy] = useState<null | "approved" | "sent_only" | "rejected">(null)
  const [error, setError] = useState("")
  async function review(decision: "approved" | "sent_only" | "rejected") {
    setBusy(decision)
    setError("")
    try {
      const response = await fetch(`/api/admin/external-resale-orders/${orderId}/review`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, evidenceAt, note, matched }),
      })
      if (!response.ok) throw new Error()
      router.refresh()
    } catch {
      setError(t("error"))
    } finally { setBusy(null) }
  }
  const noteReady = note.trim().length >= 5
  return (
    <div className="space-y-4 border-t border-line pt-5">
      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-line bg-surface/60 p-3 text-sm leading-6 has-[:checked]:border-lime/60">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--lime)]" checked={matched} onChange={e => setMatched(e.target.checked)} />
        {t("checked")}
      </label>
      <label className="block text-sm font-semibold text-white">
        {t("noteLabel")}
        <textarea rows={2} className="tt-field mt-2 block" maxLength={1000} value={note} onChange={e => setNote(e.target.value)} />
      </label>
      <p className="text-sm text-muted" aria-live="polite">{noteReady ? t("noteReady") : t("noteHint")}</p>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <HoldToConfirm
          tone="lime"
          variant="primary"
          disabled={busy !== null || !matched || !noteReady}
          onConfirm={() => void review("approved")}
          className="disabled:opacity-40"
        >
          {t("approve")}
        </HoldToConfirm>
        <ProgressButton
          type="button"
          variant="secondary"
          state={busy === "sent_only" ? "loading" : "idle"}
          disabled={busy !== null || !noteReady}
          onClick={() => review("sent_only")}
          className="disabled:opacity-40"
        >
          {t("sentOnly")}
        </ProgressButton>
        <HoldToConfirm tone="danger" disabled={busy !== null || !noteReady} onConfirm={() => review("rejected")} className="disabled:opacity-40">
          {t("reject")}
        </HoldToConfirm>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  )
}
