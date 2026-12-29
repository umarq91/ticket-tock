"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { formatInTimeZone } from "date-fns-tz"

import { Collapse, HoldToConfirm, ProgressButton, TabPill } from "@/components/motion"
import { DateTimePicker } from "@/components/ui/DateTimePicker"

const KNOWN_ERRORS = [
  "invalid_event_end",
  "listing_already_reviewed_or_withdrawn",
  "event_date_changed_refresh_and_review",
  "invalid_evidence_or_ticket_type",
  "event_too_soon",
  "seller_onboarding_incomplete",
  "access_denied",
]

export function ExternalResaleReviewActions({ listingId, reviewedStartsAt, timeZone }: {
  listingId: string
  timeZone: string
  reviewedStartsAt: string
}) {
  const t = useTranslations("UiDashboard.listingReview")
  const router = useRouter()
  const [choice, setChoice] = useState<"approve" | "reject" | null>(null)
  const [endsAtLocal, setEndsAtLocal] = useState("")
  const [checkedEvidence, setCheckedEvidence] = useState(false)
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const endAfter = (hours: number) =>
    formatInTimeZone(new Date(new Date(reviewedStartsAt).getTime() + hours * 3600000), timeZone, "yyyy-MM-dd'T'HH:mm")

  async function review(decision: "approve" | "reject") {
    setBusy(true)
    setError("")
    try {
      const result = await fetch(
        `/api/admin/external-resale-listings/${listingId}/review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(decision === "approve"
            ? { decision, checkedEvidence, reviewedStartsAt, endsAtLocal }
            : { decision, reason }),
        },
      )
      const data = await result.json()
      if (!result.ok) {
        setError(t(`errors.${KNOWN_ERRORS.includes(data.error) ? data.error : "failed"}`))
        return
      }
      router.refresh()
    } catch {
      setError(t("errors.unconfirmed"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="border-t border-line pt-5">
      <h3 className="text-lg font-bold">{t("title")}</h3>
      <TabPill
        className="mt-3"
        label={t("choiceLabel")}
        value={choice ?? ""}
        onChange={value => { if (!busy) { setChoice(value as "approve" | "reject"); setError("") } }}
        items={[
          { value: "approve", label: t("yes") },
          { value: "reject", label: t("no") },
        ]}
      />
      <Collapse open={choice === "approve"}>
        <div className="mt-5 max-w-xl space-y-4">
          <DateTimePicker label={t("endLabel")} min={endAfter(0)} max={endAfter(7 * 24)}
            hint={t("endHint", { zone: timeZone.replaceAll("_", " ") })}
            shortcuts={[2, 3, 4, 5].map(hours => ({ label: t("endShortcut", { hours }), value: endAfter(hours) }))}
            onValueChange={setEndsAtLocal} />
          <label className="flex cursor-pointer items-start gap-3 rounded-md border border-line bg-surface/60 p-3 text-sm leading-relaxed has-[:checked]:border-lime/60">
            <input type="checkbox" checked={checkedEvidence} onChange={e => setCheckedEvidence(e.target.checked)} className="mt-1 size-5 shrink-0 accent-[var(--lime)]" />
            {t("checked")}
          </label>
          <ProgressButton type="button" state={busy && choice === "approve" ? "loading" : "idle"} loadingLabel={t("publishing")}
            disabled={busy || !checkedEvidence || !endsAtLocal}
            onClick={() => void review("approve")} className="disabled:opacity-40">
            {t("approve")}
          </ProgressButton>
        </div>
      </Collapse>
      <Collapse open={choice === "reject"}>
        <div className="mt-5 max-w-xl space-y-4">
          <label className="block text-sm font-semibold">
            {t("reasonLabel")}
            <span className="mt-1 block font-normal text-muted">{t("reasonHint")}</span>
            <textarea rows={3} value={reason} onChange={e => setReason(e.target.value)}
              maxLength={1000} placeholder={t("reasonPlaceholder")}
              className="tt-field mt-2 block" />
          </label>
          <HoldToConfirm tone="danger" disabled={busy || reason.trim().length < 3}
            onConfirm={() => void review("reject")} className="disabled:opacity-40">
            {busy ? t("rejecting") : t("reject")}
          </HoldToConfirm>
        </div>
      </Collapse>
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
    </div>
  )
}
