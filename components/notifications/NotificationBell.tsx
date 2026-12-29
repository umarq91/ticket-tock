"use client"

import { ArrowRight, Bell } from "lucide-react"
import { useTranslations } from "next-intl"
import Link from "next/link"
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from "react"

import { Skeleton, SkeletonText } from "@/components/motion"
import type { NotificationItem } from "@/lib/notifications/types"

import { MarkAllRead } from "./MarkAllRead"
import { useNotifications } from "./NotificationProvider"
import { NotificationRow } from "./NotificationRow"
import { useClock } from "./useClock"
import { byUrgency, isOpen } from "./windows"

const TODO_SHOWN = 5
const NEWS_SHOWN = 6
const CLOSE_MS = 130

/**
 * The bell in the header, with what to do and what is new. Under the header on
 * phones, a dropdown from the bell on wider screens. Opening it marks nothing
 * as read.
 */
export function NotificationBell({ sheetClassName }: {
  /** Height limit on phones, where the panel starts under the whole header. */
  sheetClassName: string
}) {
  const t = useTranslations("NotificationsUi")
  const { signedIn, counts, panelOpen, setPanelOpen } = useNotifications()
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [closing, setClosing] = useState(false)

  const close = useCallback((focus = false) => {
    setClosing(true)
    clearTimeout(closeTimer.current)
    closeTimer.current = setTimeout(() => {
      setPanelOpen(false)
      setClosing(false)
    }, CLOSE_MS)
    if (focus) button.current?.focus()
  }, [setPanelOpen])

  function open() {
    clearTimeout(closeTimer.current)
    setClosing(false)
    setPanelOpen(true)
  }

  // Grow out of the bell, wherever the panel sits.
  useLayoutEffect(() => {
    if (!panelOpen || !panel.current || !button.current) return
    const from = button.current.getBoundingClientRect()
    panel.current.style.setProperty("--origin-x", `${from.left + from.width / 2 - panel.current.getBoundingClientRect().left}px`)
    panel.current.style.setProperty("--origin-y", "-6px")
  }, [panelOpen])

  useEffect(() => {
    if (!panelOpen) return
    const outside = (event: Event) => { if (!root.current?.contains(event.target as Node)) close() }
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") close(true) }
    document.addEventListener("pointerdown", outside)
    document.addEventListener("focusin", outside)
    document.addEventListener("keydown", key)
    return () => {
      document.removeEventListener("pointerdown", outside)
      document.removeEventListener("focusin", outside)
      document.removeEventListener("keydown", key)
    }
  }, [panelOpen, close])

  if (!signedIn) return null

  const shown = panelOpen && !closing
  const total = counts.todo + counts.unread
  const label = [
    t("title"),
    counts.todo > 0 && t("todoCount", { count: counts.todo }),
    counts.unread > 0 && t("unreadCount", { count: counts.unread }),
  ].filter(Boolean).join(", ")

  return (
    <div ref={root} className="shrink-0 sm:relative">
      <button
        ref={button}
        type="button"
        aria-expanded={shown}
        aria-controls={panelOpen ? id : undefined}
        aria-label={label}
        onClick={() => (shown ? close() : open())}
        className="relative flex size-11 items-center justify-center rounded-md transition-colors hover:bg-white/10 aria-expanded:bg-white/10"
      >
        <Bell aria-hidden="true" className="size-5" />
        {total > 0 && (
          <span
            aria-hidden="true"
            className={`tt-mono absolute top-0.5 left-[1.3rem] flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1 text-[0.6875rem] leading-none text-black ring-2 ring-background ${counts.todo > 0 ? "bg-warning" : "bg-lime"}`}
          >
            {total > 99 ? "99+" : total}
          </span>
        )}
      </button>
      {panelOpen && (
        <section
          ref={panel}
          id={id}
          aria-labelledby={`${id}-title`}
          data-closing={closing}
          className={`tt-menu flex flex-col overflow-hidden !p-0 max-sm:inset-x-0 max-sm:top-full max-sm:!rounded-none max-sm:!border-x-0 sm:top-[calc(100%+8px)] sm:right-0 sm:max-h-[min(40rem,calc(100dvh-88px))] sm:w-[25rem] ${sheetClassName}`}
        >
          <Panel titleId={`${id}-title`} onClose={close} />
        </section>
      )}
    </div>
  )
}

function Panel({ titleId, onClose }: { titleId: string, onClose: () => void }) {
  const t = useTranslations("NotificationsUi")
  const { status, counts, recent, todos, inbox } = useNotifications()
  const now = useClock()

  const todo = byUrgency(todos.items.filter(isOpen)).slice(0, TODO_SHOWN)
  const more = counts.todo - todo.length
  const news = recent.items.filter(item => !isOpen(item)).slice(0, NEWS_SHOWN)
  const hasUnread = counts.unread > 0 || todos.items.some(item => !item.read)

  const leave = (event: MouseEvent) => {
    // Opening in a new tab keeps the panel here.
    if (!event.metaKey && !event.ctrlKey && !event.shiftKey) onClose()
  }
  const select = (item: NotificationItem, event: MouseEvent) => {
    inbox.markRead(item)
    leave(event)
  }
  const row = (item: NotificationItem) => (
    <li key={item.id}><NotificationRow item={item} now={now} layout="panel" onSelect={select} /></li>
  )

  return (
    <>
      <div className="flex min-h-[3.25rem] shrink-0 flex-wrap items-center justify-between gap-x-3 border-b border-line py-1 pr-2 pl-4">
        <h2 id={titleId} className="text-base font-bold text-white">{t("title")}</h2>
        {status === "ready" && <MarkAllRead hasUnread={hasUnread} onMarkAll={inbox.markAllRead} />}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {status === "loading" ? (
          <div role="status" aria-label={t("loading")} className="divide-y divide-line">
            {[0, 1, 2].map(index => (
              <div key={index} className="flex gap-3 px-3 py-4">
                <Skeleton className="size-9 shrink-0" />
                <div className="flex-1"><SkeletonText lines={2} /></div>
              </div>
            ))}
          </div>
        ) : status === "error" ? (
          <div role="alert" className="px-6 py-8 text-center">
            <p className="text-sm text-muted">{t("loadError")}</p>
            <button type="button" className="tt-secondary mt-4" onClick={inbox.refresh}>{t("tryAgain")}</button>
          </div>
        ) : !todo.length && !news.length ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-bold text-white">{t("empty.all.title")}</p>
            <p className="mt-1 text-sm text-muted">{t("empty.all.body")}</p>
          </div>
        ) : (
          <>
            {todo.length > 0 && (
              <section aria-labelledby={`${titleId}-todo`}>
                <h3 id={`${titleId}-todo`} className="flex items-center gap-2 px-3 pt-3 pb-1 text-xs font-bold text-warning">
                  {t("tabs.todo")} <span className="tt-mono">{counts.todo}</span>
                </h3>
                <ul className="divide-y divide-line">{todo.map(row)}</ul>
                {more > 0 && (
                  <Link
                    href="/notifications?view=todo"
                    prefetch={false}
                    onClick={leave}
                    className="flex min-h-11 items-center border-t border-line px-3 text-sm font-semibold text-warning hover:text-white focus-visible:-outline-offset-2"
                  >
                    {t("moreTodo", { count: more })}
                  </Link>
                )}
              </section>
            )}
            {news.length > 0 && (
              <section aria-labelledby={`${titleId}-news`} className={todo.length ? "border-t border-line" : ""}>
                <h3 id={`${titleId}-news`} className="flex items-center gap-2 px-3 pt-3 pb-1 text-xs font-bold text-muted">
                  {t("recent")}
                </h3>
                <ul className="divide-y divide-line">{news.map(row)}</ul>
              </section>
            )}
          </>
        )}
      </div>

      <Link
        href="/notifications"
        prefetch={false}
        onClick={leave}
        className="group flex min-h-12 shrink-0 items-center justify-between gap-3 border-t border-line px-4 text-sm font-semibold text-white transition-colors hover:text-lime focus-visible:-outline-offset-2"
      >
        {t("seeAll")}
        <ArrowRight aria-hidden="true" className="size-4 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" />
      </Link>
    </>
  )
}
