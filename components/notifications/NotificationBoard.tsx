"use client"

import { useFormatter, useTranslations } from "next-intl"
import Link from "next/link"
import { useEffect, useState } from "react"

import { TabPill } from "@/components/motion"
import type { NotificationCounts, NotificationItem } from "@/lib/notifications/types"

import { fetchNotifications, RECENT_LIMIT } from "./inboxClient"
import { MarkAllRead } from "./MarkAllRead"
import { useNotifications } from "./NotificationProvider"
import { NotificationRow } from "./NotificationRow"
import { useClock } from "./useClock"
import {
  appendWindow, applyRead, mergeUnread, mergeWindow, type NotificationView, type NotificationWindow,
} from "./windows"

const DAY = 24 * 60 * 60 * 1000

/**
 * The notifications page: tabs, "Mark all read" and the list by day. It starts
 * from what the server rendered and then follows the same inbox as the bell.
 */
export function NotificationBoard({ view, initial, counts: initialCounts, unreadTodo, renderedAt }: {
  view: NotificationView
  initial: NotificationWindow
  counts: NotificationCounts
  /** Things to do that are also unread; the Unread tab lists them too. */
  unreadTodo: number
  renderedAt: number
}) {
  const t = useTranslations("NotificationsUi")
  const format = useFormatter()
  const { inbox, checks, recent, todos, readKeys, counts: liveCounts } = useNotifications()
  const now = useClock(renderedAt)

  // The page's own answer is newer than the inbox's until the next check.
  const [source, setSource] = useState({ initial, checks })
  const [loaded, setLoaded] = useState(initial)
  if (source.initial !== initial) {
    setSource({ initial, checks })
    setLoaded(view === "unread" ? mergeUnread(loaded, initial.items) : mergeWindow(loaded, initial))
  }
  const live = checks > source.checks

  const shown = !live ? loaded
    : view === "all" ? mergeWindow(loaded, recent)
      : view === "todo" ? mergeWindow(loaded, todos)
        : mergeUnread(loaded, [...recent.items, ...todos.items])
  // Keep what came in, so reading it does not make it leave the Unread tab.
  if (view === "unread" && shown.items.length > loaded.items.length) setLoaded(shown)
  const items = applyRead(shown.items, readKeys)

  const counts = live ? liveCounts : initialCounts
  const unreadTodos = live ? todos.items.filter(item => !item.read).length : unreadTodo
  const unread = counts.unread + unreadTodos

  useEffect(() => inbox.remember(loaded.items), [inbox, loaded])
  // Changing tabs keeps the same address path, so ask for a check here.
  useEffect(() => inbox.refresh(), [inbox, initial])

  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  async function loadMore() {
    setLoading(true)
    setFailed(false)
    try {
      const page = await fetchNotifications({ view, limit: RECENT_LIMIT, cursor: shown.nextCursor })
      setLoaded(appendWindow(shown, page))
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  const dayKey = (date: Date | number) => format.dateTime(date, { year: "numeric", month: "2-digit", day: "2-digit" })
  const today = dayKey(now)
  const yesterday = dayKey(now - DAY)
  const thisYear = format.dateTime(now, { year: "numeric" })
  const days: { key: string, label: string, items: NotificationItem[] }[] = []
  for (const item of items) {
    const at = new Date(item.at)
    const key = dayKey(at)
    if (days.at(-1)?.key !== key) {
      days.push({
        key,
        label: key === today ? t("today") : key === yesterday ? t("yesterday") : format.dateTime(at, {
          weekday: "long", day: "numeric", month: "long",
          ...(format.dateTime(at, { year: "numeric" }) !== thisYear && { year: "numeric" }),
        }),
        items: [],
      })
    }
    days.at(-1)?.items.push(item)
  }

  return (
    <>
      <div className="mt-7 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <nav aria-label={t("tabsLabel")} className="min-w-0 max-w-full">
          <TabPill
            label={t("tabsLabel")}
            value={view}
            items={[
              { value: "all", label: t("tabs.all"), href: "/notifications" },
              { value: "todo", label: t("tabs.todo"), href: "/notifications?view=todo", count: counts.todo },
              { value: "unread", label: t("tabs.unread"), href: "/notifications?view=unread", count: unread },
            ]}
          />
        </nav>
        <MarkAllRead hasUnread={unread > 0} onMarkAll={inbox.markAllRead} className="-mx-2" />
      </div>

      {items.length === 0 ? (
        <div className="mt-6 border-y border-line py-16 text-center">
          <h2 className="text-lg font-bold text-white">{t(`empty.${view}.title`)}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">{t(`empty.${view}.body`)}</p>
        </div>
      ) : days.map(day => (
        <section key={day.key} aria-labelledby={`day-${day.key.replace(/\D/g, "")}`} className="mt-8">
          <h2
            id={`day-${day.key.replace(/\D/g, "")}`}
            className="border-b border-line px-3 pb-2 text-sm font-bold text-white first-letter:uppercase"
            suppressHydrationWarning
          >
            {day.label}
          </h2>
          <ul className="divide-y divide-line border-b border-line">
            {day.items.map(item => (
              <li key={item.id}>
                <NotificationRow item={item} now={now} layout="page" clock={day.key !== today} onSelect={inbox.markRead} />
              </li>
            ))}
          </ul>
        </section>
      ))}

      {shown.nextCursor && (
        <div className="mt-6 text-center">
          <button type="button" className="tt-secondary" aria-disabled={loading} onClick={() => { if (!loading) void loadMore() }}>
            {loading ? t("loadingMore") : t("loadMore")}
          </button>
          {failed && <p role="alert" className="mt-3 text-sm text-danger">{t("loadMoreError")}</p>}
        </div>
      )}

      <p className="mt-10 text-sm leading-6 text-muted">
        {t.rich("push", {
          link: chunks => (
            <Link href="/account#notifications" className="font-semibold text-white underline decoration-line underline-offset-4 hover:text-lime hover:decoration-lime">
              {chunks}
            </Link>
          ),
        })}
      </p>
    </>
  )
}
