// components/admin/TockMissionEarningControls.tsx

"use client"

import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState } from "react"
import { HoldToConfirm } from "@/components/motion"

type Action = "hold" | "release_hold" | "reverse" | "restore"

export function TockMissionEarningControls({
  earningId,
  heldByAdmin,
  manuallyReversed,
}: {
  earningId: string
  heldByAdmin: boolean
  manuallyReversed: boolean
}) {
  const t = useTranslations("AdminTockMission")
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [note, setNote] = useState("")

  async function run(action: Action) {
    if (busy) return

    setBusy(true)
    setError(false)

    try {
      const response = await fetch(`/api/admin/tockmission/earnings/${earningId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note: action === "hold" || action === "reverse" ? note || null : null }),
      })

      if (!response.ok) {
        setError(true)
      } else {
        setNote("")
        router.refresh()
      }
    } catch {
      setError(true)
    }

    setBusy(false)
  }

  return (
    <div className="space-y-3">
      <label className="block text-sm font-semibold text-white">
        {t("actions.notePrompt")}
        <input className="tt-field mt-2" value={note} maxLength={500} onChange={event => setNote(event.target.value)} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <HoldToConfirm tone="lime" disabled={busy} onConfirm={() => void run(heldByAdmin ? "release_hold" : "hold")}>
          {heldByAdmin ? t("actions.releaseHold") : t("actions.hold")}
        </HoldToConfirm>
        <HoldToConfirm tone={manuallyReversed ? "lime" : "danger"} disabled={busy} onConfirm={() => void run(manuallyReversed ? "restore" : "reverse")}>
          {manuallyReversed ? t("actions.restore") : t("actions.reverse")}
        </HoldToConfirm>
      </div>
      {error && <span role="alert" className="text-sm text-danger">{t("actions.failed")}</span>}
    </div>
  )
}
