"use client"

import { useTranslations } from "next-intl"
import { useEffect, useRef, useState, type ReactNode } from "react"

/**
 * For irreversible or costly actions: press and hold (pointer, Space or
 * Enter) while a fill sweeps across; letting go early rewinds it. When the
 * fill completes it calls onConfirm, or with type="submit" submits its form.
 */
export function HoldToConfirm({ children, onConfirm, duration = 1200, tone = "danger", variant = "secondary", holdingLabel, doneLabel, disabled, type = "button", name, value, form, className = "" }: {
  children: ReactNode
  onConfirm?: () => void
  duration?: number
  tone?: "danger" | "lime"
  variant?: "primary" | "secondary"
  holdingLabel?: ReactNode
  doneLabel?: ReactNode
  disabled?: boolean
  type?: "button" | "submit"
  name?: string
  value?: string
  form?: string
  className?: string
}) {
  const t = useTranslations("Motion")
  const ref = useRef<HTMLButtonElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [holding, setHolding] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => () => clearTimeout(timer.current), [])

  function start() {
    if (disabled || done) return
    setHolding(true)
    timer.current = setTimeout(() => {
      setHolding(false)
      setDone(true)
      navigator.vibrate?.(12)
      if (type === "submit") {
        const button = ref.current
        button?.form?.requestSubmit(button)
      }
      onConfirm?.()
      setTimeout(() => setDone(false), 1400)
    }, duration)
  }

  function cancel() {
    clearTimeout(timer.current)
    setHolding(false)
  }

  return (
    <button
      ref={ref}
      type={type === "submit" ? "submit" : "button"}
      name={name}
      value={value}
      form={form}
      disabled={disabled}
      data-tone={tone}
      data-holding={holding}
      data-done={done}
      className={`${variant === "primary" ? "tt-primary" : "tt-secondary"} tt-hold ${className}`}
      style={{ "--hold": `${duration}ms` } as React.CSSProperties}
      onClick={event => { if (type === "submit") event.preventDefault() }}
      onPointerDown={event => { if (event.button === 0) { event.currentTarget.setPointerCapture(event.pointerId); start() } }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onContextMenu={event => event.preventDefault()}
      onKeyDown={event => { if ((event.key === " " || event.key === "Enter") && !event.repeat) { event.preventDefault(); start() } }}
      onKeyUp={event => { if (event.key === " " || event.key === "Enter") cancel() }}
      onBlur={cancel}
    >
      <span aria-hidden className="tt-hold__fill" />
      <span aria-live="polite">{done ? (doneLabel ?? t("confirmed")) : holding ? (holdingLabel ?? t("holding")) : children}</span>
      <span className="sr-only"> ({t("holdToConfirm")})</span>
    </button>
  )
}
