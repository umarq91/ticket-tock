"use client"

import { useEffect, useId, useState, type ReactNode } from "react"

/**
 * A switch whose thumb squashes as it travels. Controlled (checked +
 * onCheckedChange) or uncontrolled (defaultChecked). With name it also sends
 * "on" in a surrounding form.
 */
export function Toggle({ checked, defaultChecked = false, onCheckedChange, label, description, disabled, name, className = "", hideLabel = false }: {
  checked?: boolean
  defaultChecked?: boolean
  onCheckedChange?: (checked: boolean) => void
  label: ReactNode
  description?: ReactNode
  disabled?: boolean
  name?: string
  className?: string
  hideLabel?: boolean
}) {
  const id = useId()
  const [inner, setInner] = useState(defaultChecked)
  const on = checked ?? inner
  const [bump, setBump] = useState(false)

  useEffect(() => {
    if (!bump) return
    const timer = setTimeout(() => setBump(false), 450)
    return () => clearTimeout(timer)
  }, [bump])

  return (
    <div className={`flex items-center justify-between gap-4 ${className}`}>
      <span className={hideLabel ? "sr-only" : "min-w-0"}>
        <label htmlFor={id} className="block text-sm font-semibold text-white">{label}</label>
        {description && <span id={`${id}-d`} className="mt-0.5 block text-sm text-muted">{description}</span>}
      </span>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={on}
        aria-describedby={description ? `${id}-d` : undefined}
        disabled={disabled}
        data-bump={bump}
        className="tt-toggle disabled:opacity-50"
        onClick={() => {
          const next = !on
          if (checked === undefined) setInner(next)
          setBump(true)
          onCheckedChange?.(next)
        }}
      >
        <span className="tt-toggle__thumb" />
      </button>
      {name && on && <input type="hidden" name={name} value="on" />}
    </div>
  )
}
