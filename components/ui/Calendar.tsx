"use client"

// The month grid behind every date field. Days are plain "YYYY-MM-DD" keys:
// no time zone is involved, the caller decides what a day means.

import { ChevronLeft, ChevronRight } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useRef, useState, type KeyboardEvent } from "react"

import styles from "./DateTimePicker.module.css"

const utc = (key: string) => new Date(key + "T00:00:00Z")
const toKey = (date: Date) => date.toISOString().slice(0, 10)

function addDays(key: string, count: number) {
  const date = utc(key)
  date.setUTCDate(date.getUTCDate() + count)
  return toKey(date)
}

// Same day in another month, or that month's last day (31 Jan → 28 Feb).
function addMonths(key: string, count: number) {
  const date = utc(key)
  const day = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + count)
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(day, last))
  return toKey(date)
}

/** The visitor's own calendar day. */
export function localToday() {
  const now = new Date()
  return toKey(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())))
}

export function Calendar({ value, onSelect, min, max, today, marks }: {
  value: string | null
  onSelect: (day: string) => void
  min?: string
  max?: string
  today?: string
  /** Days that have something on them; they get a lime dot. */
  marks?: readonly string[]
}) {
  const t = useTranslations("DateTimePicker")
  const locale = useLocale()
  const grid = useRef<HTMLDivElement>(null)
  const [now] = useState(() => today ?? localToday())
  const clamp = (key: string) => min && key < min ? min : max && key > max ? max : key
  // The one day Tab can reach; the arrow keys move it.
  const [cursor, setCursor] = useState(() =>
    clamp(value ?? [...marks ?? []].sort().find(day => day >= now) ?? now))
  const [previous, setPrevious] = useState(value)
  // A shortcut changed the day: show its month.
  if (previous !== value) {
    setPrevious(value)
    if (value) setCursor(value)
  }

  const month = cursor.slice(0, 7)
  const first = month + "-01"
  const start = addDays(first, -((utc(first).getUTCDay() + 6) % 7)) // Weeks start on Monday.
  const weeks = Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => addDays(start, week * 7 + day)))
    .filter(week => week.some(day => day.startsWith(month)))
  const format = (options: Intl.DateTimeFormatOptions, key: string) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(utc(key))
  const disabled = (key: string) => Boolean((min && key < min) || (max && key > max))

  function onKeyDown(event: KeyboardEvent) {
    const weekday = (utc(cursor).getUTCDay() + 6) % 7
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDays(cursor, -1), ArrowRight: () => addDays(cursor, 1),
      ArrowUp: () => addDays(cursor, -7), ArrowDown: () => addDays(cursor, 7),
      Home: () => addDays(cursor, -weekday), End: () => addDays(cursor, 6 - weekday),
      PageUp: () => addMonths(cursor, -1), PageDown: () => addMonths(cursor, 1),
    }
    const next = moves[event.key]?.()
    if (!next) return
    event.preventDefault()
    setCursor(clamp(next))
    requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus())
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <button type="button" aria-label={t("previousMonth")} className={styles.arrow}
          disabled={Boolean(min && first <= min)} onClick={() => setCursor(clamp(addMonths(cursor, -1)))}>
          <ChevronLeft aria-hidden className="size-5" />
        </button>
        <p aria-live="polite" className="tt-display text-xl text-white">{format({ month: "long", year: "numeric" }, first)}</p>
        <button type="button" aria-label={t("nextMonth")} className={styles.arrow}
          disabled={Boolean(max && addMonths(first, 1) > max)} onClick={() => setCursor(clamp(addMonths(cursor, 1)))}>
          <ChevronRight aria-hidden className="size-5" />
        </button>
      </div>
      <div ref={grid} role="grid" aria-label={format({ month: "long", year: "numeric" }, first)} onKeyDown={onKeyDown} className={`${styles.grid} mt-2`}>
        <div role="row" className={styles.week}>
          {weeks[0].map(day => (
            <span key={day} role="columnheader" aria-label={format({ weekday: "long" }, day)} className="py-1 text-xs font-bold uppercase text-muted">
              {format({ weekday: "narrow" }, day)}
            </span>
          ))}
        </div>
        {weeks.map(week => (
          <div key={week[0]} role="row" className={styles.week}>
            {week.map(day => day.startsWith(month) ? (
              <div key={day} role="gridcell" aria-selected={day === value}>
                <button type="button" className={styles.day} tabIndex={day === cursor ? 0 : -1}
                  disabled={disabled(day)} data-today={day === now || undefined} data-selected={day === value || undefined}
                  data-marked={marks?.includes(day) || undefined}
                  aria-current={day === now ? "date" : undefined}
                  aria-label={format({ dateStyle: "full" }, day)}
                  onClick={() => { setCursor(day); onSelect(day) }}>
                  {Number(day.slice(8))}
                </button>
              </div>
            ) : <span key={day} role="gridcell" />)}
          </div>
        ))}
      </div>
    </div>
  )
}
