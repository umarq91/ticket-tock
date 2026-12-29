"use client"

import { Search, X } from "lucide-react"
import { useTranslations } from "next-intl"
import { useId, useRef, useState, type InputHTMLAttributes } from "react"

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> & {
  /** Visible to screen readers; defaults to "Search". */
  label?: string
  /** Stay open even when empty (e.g. on a dedicated search page). */
  alwaysOpen?: boolean
  /** CSS widths for the collapsed and open states. */
  collapsedWidth?: string
  openWidth?: string
  className?: string
  onValueChange?: (value: string) => void
}

/**
 * A search field that sits as a round icon and stretches open on focus or
 * click. Escape clears it, then closes it. Put it inside a <form> to submit.
 */
export function SearchExpand({
  label,
  alwaysOpen = false,
  collapsedWidth,
  openWidth,
  className = "",
  defaultValue,
  value: controlled,
  onValueChange,
  onFocus,
  onBlur,
  onKeyDown,
  ...input
}: Props) {
  const t = useTranslations("Motion")
  const id = useId()
  const ref = useRef<HTMLInputElement>(null)
  const [uncontrolled, setUncontrolled] = useState(String(defaultValue ?? ""))
  const value = controlled !== undefined ? String(controlled) : uncontrolled
  const [focused, setFocused] = useState(false)
  const open = alwaysOpen || focused || value.length > 0

  function update(next: string) {
    if (controlled === undefined) setUncontrolled(next)
    onValueChange?.(next)
  }

  return (
    <div
      className={`tt-search ${className}`}
      data-open={open}
      data-filled={value.length > 0}
      style={{
        ...(collapsedWidth ? { "--tt-search-collapsed": collapsedWidth } : {}),
        ...(openWidth ? { "--tt-search-open": openWidth } : {}),
      } as React.CSSProperties}
      onPointerDown={event => {
        if (event.target !== ref.current) {
          event.preventDefault()
          ref.current?.focus()
        }
      }}
    >
      <label htmlFor={id} className="tt-search__icon">
        <Search aria-hidden className="h-[1.1rem] w-[1.1rem]" />
        <span className="sr-only">{label ?? t("search")}</span>
      </label>
      <input
        {...input}
        ref={ref}
        id={id}
        type="search"
        value={value}
        className="tt-search__input"
        onChange={event => update(event.target.value)}
        onFocus={event => { setFocused(true); onFocus?.(event) }}
        onBlur={event => { setFocused(false); onBlur?.(event) }}
        onKeyDown={event => {
          if (event.key === "Escape") {
            if (value) update("")
            else ref.current?.blur()
          }
          onKeyDown?.(event)
        }}
      />
      <button
        type="button"
        className="tt-search__clear"
        tabIndex={value ? 0 : -1}
        aria-label={t("clearSearch")}
        onClick={() => { update(""); ref.current?.focus() }}
      >
        <X aria-hidden className="h-4 w-4" />
      </button>
    </div>
  )
}
