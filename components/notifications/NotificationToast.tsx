"use client"

import { ArrowRight, Bell, X } from "lucide-react"
import { useTranslations } from "next-intl"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"

import type { NotificationItem } from "@/lib/notifications/types"

import { useNotifications } from "./NotificationProvider"
import { NotificationGlyph } from "./NotificationRow"

const SHOW_MS = 7_000
const CLOSE_MS = 140

/**
 * Says that something arrived while the person is on the site. Putting it away
 * changes nothing: the notification stays under the bell.
 */
export function NotificationToast() {
  const t = useTranslations("NotificationsUi")
  const pathname = usePathname()
  const { arrivals, panelOpen } = useNotifications()

  // The notifications page already shows them arrive, so there it is only
  // announced. Event pages have a buy bar at the bottom of small screens.
  const listed = pathname === "/notifications"
  const overBar = pathname.startsWith("/events/")

  return (
    <div
      role="status"
      className={`pointer-events-none fixed inset-x-0 z-[45] flex px-4 sm:justify-end sm:px-6 ${
        overBar
          ? "bottom-[calc(7rem+env(safe-area-inset-bottom))] lg:bottom-6"
          : "bottom-[max(1rem,env(safe-area-inset-bottom))] sm:bottom-6"
      }`}
    >
      {arrivals.length > 0 && !panelOpen && (listed ? (
        <span className="sr-only">{t("newCount", { count: arrivals.length })}</span>
      ) : (
        <ToastCard key={arrivals.at(-1)?.id} items={arrivals} />
      ))}
    </div>
  )
}

function ToastCard({ items }: { items: NotificationItem[] }) {
  const t = useTranslations("NotificationsUi")
  const { inbox } = useNotifications()
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const single = items.length === 1 ? items[0] : null

  const dismiss = useCallback(() => {
    setClosing(true)
    clearTimeout(closeTimer.current)
    closeTimer.current = setTimeout(() => inbox.dismissArrivals(items), CLOSE_MS)
  }, [inbox, items])

  // Starts again when another one arrives.
  useEffect(() => {
    if (hovered || focused) return
    const timer = setTimeout(dismiss, SHOW_MS)
    return () => clearTimeout(timer)
  }, [hovered, focused, dismiss])

  return (
    <div
      data-closing={closing}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onKeyDown={event => { if (event.key === "Escape") dismiss() }}
      className="tt-toast pointer-events-auto flex w-full items-start gap-1 rounded-md border border-[#5a5c61] bg-[#111214] p-1.5 text-white sm:w-[24rem]"
    >
      <Link
        href={single ? single.href : "/notifications"}
        prefetch={false}
        onClick={() => {
          if (single) inbox.markRead(single)
          inbox.dismissArrivals(items)
        }}
        className="group flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-[4px] p-1.5 focus-visible:-outline-offset-2"
      >
        {single ? <NotificationGlyph item={single} /> : (
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-md border border-line text-lime">
            <Bell className="size-[1.125rem]" />
          </span>
        )}
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <span className="line-clamp-3 text-sm leading-5 font-bold">
            {single ? single.title : t("newCount", { count: items.length })}
          </span>
          <span className="mt-0.5 inline-flex items-center gap-1 text-[0.8125rem] leading-5 font-semibold text-muted group-hover:text-lime">
            {single?.cta ?? t("view")}
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </span>
        </span>
      </Link>
      <button
        type="button"
        aria-label={t("dismiss")}
        onClick={dismiss}
        className="grid size-11 shrink-0 place-items-center rounded-[4px] text-muted transition-colors hover:text-white focus-visible:-outline-offset-2"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  )
}
