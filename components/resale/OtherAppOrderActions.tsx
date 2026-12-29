// components/resale/OtherAppOrderActions.tsx
//
// The buttons on a TockTrade order for a ticket from another app (website):
// buyer "I accepted the transfer" and "Report a problem"; seller "I've sent
// the transfer" and replying to a report. Same server route as the app.

"use client"

import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState } from "react"
import styles from "./EvidenceUpload.module.css"
import { Collapse, HoldToConfirm, ProgressButton } from "@/components/motion"

type Action =
  | { action: "mark_sent"; evidence?: string }
  | { action: "confirm_received"; evidence?: string }
  | { action: "open_claim"; reason: string; description: string }
  | { action: "respond_claim"; response: string }

export function OtherAppOrderActions({
  orderId,
  role,
  status,
  claimState,
  claimReasons,
  canConfirm,
  platformLabel,
  requiresTransferEvidence = false,
  canResubmitTransferProof = false,
  transferReviewRequired = false,
}: {
  orderId: string
  role: "buyer" | "seller"
  status: string
  claimState: string | null
  // Reasons the buyer can report right now (the server checks again).
  claimReasons: string[]
  // "I accepted the transfer" is offered (also during an automatic review).
  canConfirm: boolean
  platformLabel: string
  requiresTransferEvidence?: boolean
  canResubmitTransferProof?: boolean
  transferReviewRequired?: boolean
}) {
  const t = useTranslations("OtherAppResale.orders")
  const tRoot = useTranslations("OtherAppResale")
  const mvp = useTranslations("ResaleMvp")
  const ui = useTranslations("UiSelling")
  const [pending, setPending] = useState<Action["action"] | null>(null)
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reason, setReason] = useState<string>(claimReasons[0] ?? "")
  const [text, setText] = useState("")
  const [claimOpen, setClaimOpen] = useState(false)
  const [evidence, setEvidence] = useState<File | null>(null)
  const needsEvidence = requiresTransferEvidence &&
    ((role === "seller" && (status === "awaiting_transfer" || canResubmitTransferProof)) || (role === "buyer" && canConfirm))

  async function send(body: Action) {
    if (busy) return

    setBusy(true)
    setPending(body.action)
    setError(null)

    try {
      if (needsEvidence && (body.action === "mark_sent" || body.action === "confirm_received")) {
        if (!evidence) {
          setError(mvp("evidenceRequired"))
          return
        }
        if (evidence.size > 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(evidence.type)) {
          setError(mvp("evidenceInvalid"))
          return
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onerror = reject
          reader.onabort = reject
          reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Invalid image"))
          reader.readAsDataURL(evidence)
        })
        body = { ...body, evidence: dataUrl }
      }
      const response = await fetch(`/api/mobile/resale/external-orders/${orderId}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const result = (await response.json().catch(() => null)) as { success?: boolean; error?: string } | null

      if (!response.ok || !result?.success) {
        const key = `errors.${result?.error ?? "generic"}`
        setError(t.has(key) ? t(key) : t("errors.generic"))
        return
      }

      setText("")
      setEvidence(null)
      setClaimOpen(false)
      router.refresh()
    } catch {
      setError(t("errors.generic"))
    } finally {
      setBusy(false)
      setPending(null)
    }
  }

  const primary = "w-full min-h-12"

  const buttons: React.ReactNode[] = []

  if (role === "buyer" && canConfirm) {
    buttons.push(
      <div key="confirm" className="space-y-2">
        <HoldToConfirm tone="lime" variant="primary" disabled={busy || (needsEvidence && !evidence)} onConfirm={() => void send({ action: "confirm_received" })}
          doneLabel={ui("actions.sending")} className={primary}>
          {pending === "confirm_received" ? ui("actions.sending") : t("buyer.confirmReceived")}
        </HoldToConfirm>
        <p className="text-sm leading-6 text-muted"><span className="font-semibold text-white/85">{ui("actions.holdHint")}</span> {transferReviewRequired ? mvp("buyerOptionalConfirmation") : t("buyer.confirmHint", { platform: platformLabel })}</p>
      </div>,
    )
  }

  if (role === "seller" && (status === "awaiting_transfer" || canResubmitTransferProof)) {
    buttons.push(
      <div key="sent" className="space-y-2">
        <HoldToConfirm tone="lime" variant="primary" disabled={busy || (needsEvidence && !evidence)} onConfirm={() => void send({ action: "mark_sent" })}
          doneLabel={ui("actions.sending")} className={primary}>
          {pending === "mark_sent" ? ui("actions.sending") : canResubmitTransferProof ? mvp("resubmitTransferProof") : t("seller.markSent")}
        </HoldToConfirm>
        <p className="text-sm leading-6 text-muted">{needsEvidence && !evidence ? ui("actions.addProofFirst") : ui("actions.markSentHint")}</p>
      </div>,
    )
  }

  const canReply = role === "seller" && status === "claim_open" && claimState === "awaiting_seller"
  const canClaim = role === "buyer" && claimReasons.length > 0

  return (
    <div className="space-y-4 empty:hidden">
      {needsEvidence && (
        <div className="space-y-2">
          <label className="block text-sm font-bold text-white">
            {mvp(role === "seller" ? (transferReviewRequired ? "completedTransferEvidence" : "sentEvidence") : "acceptedEvidence")}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={event => {
                const file = event.currentTarget.files?.[0] ?? null
                if (file && (file.size > 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type))) {
                  event.currentTarget.value = ""
                  setEvidence(null)
                  setError(mvp("evidenceInvalid"))
                  return
                }
                setEvidence(file)
                setError(null)
              }}
              className={styles.upload}
            />
          </label>
          <p className="text-xs leading-5 text-muted">{mvp("evidenceHint")}</p>
        </div>
      )}
      {buttons}

      {canReply && (
        <div className="space-y-2">
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={2000}
            rows={4}
            aria-label={t("seller.replyPlaceholder")}
            placeholder={t("seller.replyPlaceholder")}
            className="tt-field block"
          />
          <ProgressButton
            type="button"
            state={pending === "respond_claim" ? "loading" : "idle"}
            disabled={busy}
            onClick={() => {
              if (text.trim().length < 10) {
                setError(tRoot("claimTooShort"))
                return
              }
              void send({ action: "respond_claim", response: text.trim() })
            }}
            className={primary}
          >
            {t("seller.sendReply")}
          </ProgressButton>
        </div>
      )}

      {canClaim && (
        <div>
          <button type="button" aria-expanded={claimOpen} onClick={() => setClaimOpen(open => !open)} className="tt-secondary w-full">
            {claimOpen ? ui("actions.cancelReport") : t("claim.title")}
          </button>
          <Collapse open={claimOpen}>
            <div className="mt-4 space-y-4 rounded-[12px] border border-danger/40 p-4 sm:p-5">
              <p id={`claim-reason-${orderId}`} className="text-base font-bold text-white">{tRoot("claimReason")}</p>
              <div role="group" aria-labelledby={`claim-reason-${orderId}`} className="flex flex-wrap gap-2">
                {claimReasons.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={reason === value}
                    onClick={() => setReason(value)}
                    className={
                      reason === value
                        ? "min-h-11 rounded-md border border-lime bg-lime/10 px-3 py-2 text-sm font-semibold text-lime"
                        : "min-h-11 rounded-md border border-[#636468] px-3 py-2 text-sm font-semibold text-white/85 hover:border-muted"
                    }
                  >
                    {t(`claim.reasons.${value}`)}
                  </button>
                ))}
              </div>
              <textarea
                value={text}
                onChange={(event) => setText(event.target.value)}
                maxLength={2000}
                rows={4}
                aria-label={t("claim.placeholder")}
                placeholder={t("claim.placeholder")}
                className="tt-field block"
              />
              <p className="text-sm leading-6 text-white/85">{ui("actions.reportHint")}</p>
              <HoldToConfirm
                tone="danger"
                disabled={busy}
                onConfirm={() => {
                  if (text.trim().length < 10) {
                    setError(tRoot("claimTooShort"))
                    return
                  }
                  void send({ action: "open_claim", reason, description: text.trim() })
                }}
                doneLabel={ui("actions.sending")}
                className="w-full"
              >
                {pending === "open_claim" ? ui("actions.sending") : t("claim.submit")}
              </HoldToConfirm>
            </div>
          </Collapse>
        </div>
      )}

      {error && (
        <p role="alert" className="tt-handoff text-sm font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
