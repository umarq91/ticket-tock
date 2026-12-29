"use client"

import {
  ArrowRight, Banknote, CalendarDays, Check, Clock3, Gift, LifeBuoy, Repeat2, RotateCcw, ShieldCheck, Tag,
  Ticket, UserRound, Users, type LucideIcon,
} from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import Link from "next/link"
import type { MouseEvent } from "react"

import type { NotificationIcon, NotificationItem, NotificationTone } from "@/lib/notifications/types"

import { isOpen } from "./windows"

const ICONS: Record<NotificationIcon, LucideIcon> = {
  ticket: Ticket,
  transfer: Repeat2,
  listing: Tag,
  money: Banknote,
  refund: RotateCcw,
  shield: ShieldCheck,
  support: LifeBuoy,
  event: CalendarDays,
  team: Users,
  account: UserRound,
  clock: Clock3,
  gift: Gift,
}

const TONES: Record<NotificationTone, string> = {
  action: "text-warning",
  warning: "text-warning",
  success: "text-lime",
  info: "text-white",
  danger: "text-danger",
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const URGENT = 3 * HOUR

/** The icon, with a lime dot on its corner while unread. */
export function NotificationGlyph({ item }: { item: NotificationItem }) {
  const Icon = ICONS[item.icon] ?? Ticket
  const done = item.action && !isOpen(item)
  return (
    <span aria-hidden="true" className={`relative grid size-9 shrink-0 place-items-center rounded-md border border-line ${done ? "text-muted" : TONES[item.tone]}`}>
      <Icon className="size-[1.125rem]" />
      {!item.read && <span className="absolute -top-1 -right-1 size-2.5 rounded-full bg-lime ring-2 ring-background" />}
    </span>
  )
}

/** "Due in 3 h", or "To do" when there is no deadline, or "Done". */
function StateChip({ item, now }: { item: NotificationItem, now: number }) {
  const t = useTranslations("NotificationsUi")
  const size = "!min-h-6 !px-2"
  if (!item.action) return null
  if (!isOpen(item)) {
    return (
      <span className={`tt-chip ${size} !text-muted`}>
        <Check aria-hidden="true" className="size-3" />
        {t("done")}
      </span>
    )
  }
  if (!item.dueAt) return <span className={`tt-chip ${size}`} data-tone="warning">{t("toDo")}</span>

  const left = Date.parse(item.dueAt) - now
  return (
    <span className={`tt-chip ${size}`} data-tone={left < URGENT ? "danger" : "warning"} suppressHydrationWarning>
      <Clock3 aria-hidden="true" className="size-3" />
      {left <= 0 ? t("due.overdue")
        : left < HOUR ? t("due.minutes", { count: Math.max(1, Math.floor(left / MINUTE)) })
          : left < 2 * DAY ? t("due.hours", { count: Math.floor(left / HOUR) })
            : t("due.days", { count: Math.floor(left / DAY) })}
    </span>
  )
}

/**
 * One notification, as a single link. `layout="page"` lines the time and the
 * action up in columns on wide screens, like the schedule.
 */
export function NotificationRow({ item, now, layout, clock = false, onSelect }: {
  item: NotificationItem
  now: number
  layout: "panel" | "page"
  /** Under a day heading: the time of day instead of "3 h ago". */
  clock?: boolean
  onSelect: (item: NotificationItem, event: MouseEvent<HTMLAnchorElement>) => void
}) {
  const t = useTranslations("NotificationsUi")
  const format = useFormatter()
  const page = layout === "page"
  const open = isOpen(item)

  const at = new Date(item.at)
  const age = now - at.getTime()
  const when = clock ? format.dateTime(at, { hour: "2-digit", minute: "2-digit" })
    : age < MINUTE ? t("now")
      : age < DAY ? format.relativeTime(at, { now, style: "narrow" })
        : format.dateTime(at, { day: "numeric", month: "short" })
  const time = (className: string) => (
    <time
      dateTime={item.at}
      title={format.dateTime(at, { dateStyle: "medium", timeStyle: "short" })}
      className={`tt-mono text-xs text-muted ${className}`}
      suppressHydrationWarning
    >
      {when}
    </time>
  )
  const cta = (className: string) => open && item.cta && (
    <span className={`min-h-9 items-center gap-1.5 rounded-md border border-[#636468] px-3 py-1.5 text-sm font-bold text-white transition-colors duration-150 group-hover:border-lime group-hover:text-lime ${className}`}>
      {item.cta}
      <ArrowRight aria-hidden="true" className="size-3.5 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" />
    </span>
  )

  return (
    <Link
      href={item.href}
      prefetch={false}
      onClick={event => onSelect(item, event)}
      className={`group grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 px-3 transition-colors duration-150 hover:bg-white/[.05] focus-visible:-outline-offset-2 ${
        page ? "py-4 sm:grid-cols-[4.75rem_2.25rem_minmax(0,1fr)_auto] sm:gap-x-4" : "py-3"
      }`}
    >
      {page && time("pt-2.5 max-sm:hidden")}
      <NotificationGlyph item={item} />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <span className={`block text-sm leading-5 ${page ? "sm:text-base sm:leading-6" : ""} ${item.read ? "font-medium text-[#d7d8db]" : "font-bold text-white"}`}>
          {!item.read && <span className="sr-only">{t("unreadPrefix")} </span>}
          {item.title}
        </span>
        <span className="mt-0.5 block text-[0.8125rem] leading-5 text-muted sm:max-w-[65ch]">{item.body}</span>
        <span className={`mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 ${page && !item.action ? "sm:hidden" : ""}`}>
          {time(page ? "sm:hidden" : "")}
          <StateChip item={item} now={now} />
          {cta(page ? "inline-flex sm:hidden" : "inline-flex")}
        </span>
      </span>
      {page && cta("hidden self-center sm:inline-flex")}
    </Link>
  )
}
