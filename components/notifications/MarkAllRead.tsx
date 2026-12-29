"use client"

import { CheckCheck } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState } from "react"

/** Clears the unread marks. Things to do stay until they are done. */
export function MarkAllRead({ hasUnread, onMarkAll, className = "" }: {
  hasUnread: boolean
  onMarkAll: () => void
  className?: string
}) {
  const t = useTranslations("NotificationsUi")
  const [marked, setMarked] = useState(false)

  return (
    <>
      <button
        type="button"
        // Stays focusable when there is nothing left, so the keyboard keeps its place.
        aria-disabled={!hasUnread}
        onClick={() => {
          if (!hasUnread) return
          onMarkAll()
          setMarked(true)
        }}
        className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm font-semibold text-white transition-colors hover:text-lime aria-disabled:cursor-default aria-disabled:text-[#8b8d92] ${className}`}
      >
        <CheckCheck aria-hidden="true" className="size-4" />
        {t("markAllRead")}
      </button>
      <span role="status" className="sr-only">{marked && !hasUnread ? t("allRead") : ""}</span>
    </>
  )
}
