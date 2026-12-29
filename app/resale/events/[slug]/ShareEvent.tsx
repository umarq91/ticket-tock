"use client"

import { useTranslations } from "next-intl"
import { Share2, Check } from "lucide-react"
import { useState } from "react"

export function ShareEvent({ path, title }: { path: string; title: string }) {
  const t = useTranslations("NightBoard")
  const [status, setStatus] = useState("")
  async function share() {
    const url = new URL(path, window.location.origin).href
    try {
      if (navigator.share) return await navigator.share({ title, url })
      await navigator.clipboard.writeText(url)
      setStatus("copied")
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return
      setStatus(url)
    }
  }
  return (
    <div className="max-w-full">
      <button type="button" onClick={share} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:text-lime" aria-live="polite">
        {status === "copied" ? <Check size={17} /> : <Share2 size={17} />}{t(status === "copied" ? "copied" : "share")}
      </button>
      {status.startsWith("http") && <input aria-label={t("share")} className="tt-field block" value={status} readOnly onFocus={e => e.target.select()} />}
    </div>
  )
}
