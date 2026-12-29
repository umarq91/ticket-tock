"use client"

import { CalendarDays, Clock3 } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react"

import { Calendar } from "./Calendar"
import styles from "./DateTimePicker.module.css"
import { PickerDialog } from "./PickerDialog"

interface DateTimePickerProps {
  /** Form field name; the value is submitted as "YYYY-MM-DDTHH:mm". */
  name?: string
  id?: string
  label: string
  hint?: string
  required?: boolean
  disabled?: boolean
  /** Same "YYYY-MM-DDTHH:mm" format as the value. Limits the days offered. */
  min?: string
  max?: string
  defaultValue?: string
  /** Time used until the person picks one, as [hour, minute]. */
  defaultTime?: [number, number]
  /**
   * The current time where the event happens ("YYYY-MM-DDTHH:mm"). When
   * given, a "Now" shortcut sets the field to it in one tap.
   */
  nowValue?: string
  /**
   * One-tap buttons that set the field to a given value, e.g. "At event
   * end" for the ticket sales end. Values use the same format; a shortcut
   * without a valid value is hidden.
   */
  shortcuts?: { label: string, value: string }[]
  /** A problem to show under the field. */
  error?: string | null
  onValueChange?: (value: string) => void
}

const pad = (value: number) => String(value).padStart(2, "0")

// Common start times, shown as one-tap shortcuts.
const QUICK_TIMES = [19, 20, 21, 22]

function parseValue(value: string | undefined) {
  const match = value?.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/)
  return match ? { date: match[1], hour: Number(match[2]), minute: Number(match[3]) } : null
}

/**
 * The date and time field used across TicketTock. Times are wall-clock times
 * (for example the venue's local time): no time-zone conversion happens
 * here. Submits through a normal form field, so forms, "required" and
 * form.reset() work as with any input.
 */
export function DateTimePicker({
  name, id, label, hint, required, disabled, min, max, defaultValue, defaultTime,
  nowValue, shortcuts = [], error, onValueChange,
}: DateTimePickerProps) {
  const t = useTranslations("DateTimePicker")
  const locale = useLocale()
  const generatedId = useId()
  const fieldId = id ?? `${name ?? "date"}-${generatedId}`

  const start = () => {
    const parsed = parseValue(defaultValue)
    return {
      date: parsed?.date ?? null as string | null,
      hour: parsed?.hour ?? defaultTime?.[0] ?? 21,
      minute: parsed?.minute ?? defaultTime?.[1] ?? 0,
    }
  }
  const [picked, setPicked] = useState(start)
  const [open, setOpen] = useState(false)
  // On phones the sheet shows one step at a time: the day, then the time.
  const [step, setStep] = useState<"date" | "time">("date")
  const [missing, setMissing] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const { date, hour, minute } = picked
  const value = date ? `${date}T${pad(hour)}:${pad(minute)}` : ""

  // Tell the form, as typing in an input would.
  const announced = useRef(value)
  useEffect(() => {
    if (announced.current === value) return
    announced.current = value
    input.current?.dispatchEvent(new Event("input", { bubbles: true }))
  }, [value])

  const restart = useRef(start)
  useEffect(() => { restart.current = start })
  useEffect(() => {
    const form = input.current?.form
    if (!form) return
    const reset = () => { setPicked(restart.current()); setMissing(false) }
    form.addEventListener("reset", reset)
    return () => form.removeEventListener("reset", reset)
  }, [])

  function update(change: Partial<typeof picked>) {
    const next = { ...picked, ...change }
    setPicked(next)
    if (next.date) {
      setMissing(false)
      onValueChange?.(`${next.date}T${pad(next.hour)}:${pad(next.minute)}`)
    }
  }

  const format = (options: Intl.DateTimeFormatOptions, at = value) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(new Date(at + ":00Z"))
  const timeLabel = (at: number, minutes = 0) =>
    format({ hour: "numeric", minute: "2-digit" }, `2024-01-01T${pad(at)}:${pad(minutes)}`)
  const display = date
    ? format({ weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })
    : null

  const uses12Hour = new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions().hour12 ?? false
  const minutes = Array.from({ length: 12 }, (_, index) => index * 5)
  if (!minutes.includes(minute)) minutes.push(minute)
  minutes.sort((a, b) => a - b)

  const oneTap = [...(nowValue ? [{ label: t("startNow"), value: nowValue }] : []), ...shortcuts]
    .flatMap(shortcut => { const parsed = parseValue(shortcut.value); return parsed ? [{ ...shortcut, parsed }] : [] })
  const problem = error || (missing ? t("required") : null)

  const chip = "inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[#636468] px-3 text-sm font-bold text-white transition-colors hover:border-white aria-pressed:border-lime aria-pressed:bg-lime aria-pressed:text-background"
  const oneTapButtons = oneTap.length > 0 && (
    <div className="mt-2 flex flex-wrap gap-2">
      {oneTap.map(shortcut => (
        <button key={shortcut.label} type="button" disabled={disabled} aria-pressed={value === shortcut.value.slice(0, 16)}
          onClick={() => update(shortcut.parsed)} className={chip}>
          {shortcut.label}
        </button>
      ))}
    </div>
  )

  return (
    <div className="relative min-w-0">
      <label htmlFor={fieldId} className="text-sm font-semibold text-white/90">{label}</label>

      {/* Holds the value for the form. Not type="hidden", so the browser's
          "required" check still works; its message is shown under the field. */}
      <input ref={input} tabIndex={-1} aria-hidden="true" name={name} value={value} required={required}
        disabled={disabled} onChange={() => {}}
        onInvalid={event => {
          event.preventDefault()
          setMissing(true)
          const first = [...event.currentTarget.form?.elements ?? []]
            .find(field => field instanceof HTMLElement && !(field instanceof HTMLFieldSetElement) &&
              "validity" in field && !(field.validity as ValidityState).valid)
          // After the browser has moved focus to the next problem.
          if (first === event.currentTarget) requestAnimationFrame(() => trigger.current?.focus())
        }}
        className="pointer-events-none absolute bottom-0 left-4 h-px w-px opacity-0" />

      <button ref={trigger} id={fieldId} type="button" disabled={disabled} aria-haspopup="dialog"
        aria-expanded={open}
        data-invalid={problem ? true : undefined}
        aria-describedby={[problem && `${fieldId}-error`, hint && `${fieldId}-hint`].filter(Boolean).join(" ") || undefined}
        onClick={() => { setStep("date"); setOpen(true) }}
        className="tt-field mt-2 flex items-center gap-3 text-left transition-colors hover:border-white data-invalid:border-danger">
        <CalendarDays aria-hidden className="size-5 shrink-0 text-lime" />
        <span className={`min-w-0 truncate ${display ? "text-white" : "text-[#a7a9ad]"}`}>{display ?? t("placeholder")}</span>
      </button>

      {oneTapButtons}
      {problem && <p id={`${fieldId}-error`} role="alert" className="mt-1.5 text-sm font-semibold text-danger">{problem}</p>}
      {hint && <p id={`${fieldId}-hint`} className="mt-1 text-xs leading-5 text-white/60">{hint}</p>}

      {open && (
        <PickerDialog title={label} onClose={() => { setOpen(false); trigger.current?.focus() }}>
          <div className={`${styles.steps} mb-3 rounded-md bg-background p-1`}>
            {([["date", CalendarDays, date ? format({ weekday: "short", day: "numeric", month: "short" }) : t("pickDate")],
              ["time", Clock3, timeLabel(hour, minute)]] as const).map(([key, Icon, text]) => (
              <button key={key} type="button" aria-pressed={step === key} onClick={() => setStep(key)}
                className="flex min-h-11 items-center justify-center gap-2 rounded-md text-sm font-bold text-muted aria-pressed:bg-[#2b2d31] aria-pressed:text-white">
                <Icon aria-hidden className="size-4 text-lime" />{text}
              </button>
            ))}
          </div>

          <div className={`${styles.body} gap-5`} data-step={step}>
            <Calendar value={date} min={min?.slice(0, 10)} max={max?.slice(0, 10)}
              onSelect={day => { update({ date: day }); setStep("time") }} />

            <div className={styles.time}>
              <p className="flex min-h-11 items-center gap-2 text-sm font-bold text-white">
                <Clock3 aria-hidden className="size-4 text-lime" />{t("time")}
              </p>
              {/* The key makes the lists scroll to the time when a phone shows this step. */}
              <div key={step} className={styles.columns}>
                <TimeColumn label={t("hour")} value={uses12Hour ? hour % 12 : hour}
                  options={Array.from({ length: uses12Hour ? 12 : 24 }, (_, index) =>
                    ({ value: index, label: uses12Hour ? String(index || 12) : pad(index) }))}
                  onChange={next => update({ hour: uses12Hour && hour >= 12 ? next + 12 : next })} />
                <TimeColumn label={t("minute")} value={minute}
                  options={minutes.map(option => ({ value: option, label: pad(option) }))}
                  onChange={next => update({ minute: next })} />
                {uses12Hour && (
                  <TimeColumn short label={t("amPm")} value={hour >= 12 ? 1 : 0}
                    options={[{ value: 0, label: t("am") }, { value: 1, label: t("pm") }]}
                    onChange={next => update({ hour: (hour % 12) + next * 12 })} />
                )}
              </div>
              {!oneTap.length && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {QUICK_TIMES.map(quick => (
                    <button key={quick} type="button" aria-pressed={hour === quick && minute === 0}
                      onClick={() => update({ hour: quick, minute: 0 })} className={`${chip} justify-center px-1`}>
                      {timeLabel(quick)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {oneTapButtons}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p aria-live="polite" className={`min-w-0 text-sm font-semibold ${display ? "text-white" : "text-muted"}`}>{display ?? t("pickDate")}</p>
            <button type="button" disabled={!date} onClick={event => event.currentTarget.closest("dialog")?.close()} className="tt-primary max-sm:w-full">{t("done")}</button>
          </div>
        </PickerDialog>
      )}
    </div>
  )
}

// A short scrolling list: click, or use the arrow keys.
function TimeColumn({ label, value, options, onChange, short }: {
  label: string
  value: number
  options: { value: number, label: string }[]
  onChange: (value: number) => void
  short?: boolean
}) {
  const id = useId()
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = list.current
    const selected = box?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (box && selected) box.scrollTop = selected.offsetTop - (box.clientHeight - selected.offsetHeight) / 2
  }, [value])

  function onKeyDown(event: KeyboardEvent) {
    const index = options.findIndex(option => option.value === value)
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: options.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    onChange(options[(next + options.length) % options.length].value)
  }

  return (
    <div ref={list} role="listbox" tabIndex={0} aria-label={label} aria-activedescendant={`${id}-${value}`}
      data-short={short || undefined} className={styles.column} onKeyDown={onKeyDown}>
      {options.map(option => (
        <div key={option.value} id={`${id}-${option.value}`} role="option" aria-selected={option.value === value}
          className={styles.option} onClick={() => onChange(option.value)}>
          {option.label}
        </div>
      ))}
    </div>
  )
}
