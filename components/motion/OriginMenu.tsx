"use client"

import Link from "next/link"
import {
  createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState,
  type ButtonHTMLAttributes, type ReactNode,
} from "react"

const CloseContext = createContext<() => void>(() => {})

/**
 * A dropdown that grows out of its trigger: the panel's transform-origin is
 * set to the trigger's centre, so it scales from wherever it was opened.
 * Closes on outside click, Escape (returning focus) and item choice.
 */
export function OriginMenu({ trigger, triggerClassName = "", triggerLabel, children, align = "end", side = "bottom", className = "", panelClassName = "" }: {
  trigger: ReactNode | ((open: boolean) => ReactNode)
  triggerClassName?: string
  /** Accessible name when the trigger shows only an icon. */
  triggerLabel?: string
  children: ReactNode
  align?: "start" | "end" | "center"
  side?: "bottom" | "top"
  className?: string
  panelClassName?: string
}) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [closing, setClosing] = useState(false)

  const close = useCallback((focus = false) => {
    setClosing(true)
    setTimeout(() => { setOpen(false); setClosing(false) }, 130)
    if (focus) button.current?.focus()
  }, [])

  useLayoutEffect(() => {
    if (!open || !panel.current || !button.current) return
    const t = button.current.getBoundingClientRect()
    const p = panel.current.getBoundingClientRect()
    panel.current.style.setProperty("--origin-x", `${t.left + t.width / 2 - p.left}px`)
    panel.current.style.setProperty("--origin-y", side === "bottom" ? "-6px" : `${p.height + 6}px`)
  }, [open, side])

  useEffect(() => {
    if (!open) return
    const outside = (event: Event) => { if (!root.current?.contains(event.target as Node)) close() }
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(true)
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const items = [...(panel.current?.querySelectorAll<HTMLElement>("a[href], button:not(:disabled)") ?? [])]
        if (!items.length) return
        event.preventDefault()
        const index = items.indexOf(document.activeElement as HTMLElement)
        items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus()
      }
    }
    document.addEventListener("pointerdown", outside)
    document.addEventListener("focusin", outside)
    document.addEventListener("keydown", key)
    return () => {
      document.removeEventListener("pointerdown", outside)
      document.removeEventListener("focusin", outside)
      document.removeEventListener("keydown", key)
    }
  }, [open, close])

  const position = [
    side === "bottom" ? "top-[calc(100%+8px)]" : "bottom-[calc(100%+8px)]",
    align === "end" ? "right-0" : align === "start" ? "left-0" : "left-1/2 -translate-x-1/2",
  ].join(" ")

  return (
    <div ref={root} className={`relative ${className}`}>
      <button
        ref={button}
        type="button"
        aria-expanded={open && !closing}
        aria-controls={id}
        aria-haspopup="menu"
        aria-label={triggerLabel}
        className={triggerClassName}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {typeof trigger === "function" ? trigger(open && !closing) : trigger}
      </button>
      {open && (
        <div ref={panel} id={id} className={`tt-menu ${position} ${panelClassName}`} data-closing={closing}>
          <CloseContext.Provider value={() => close()}>{children}</CloseContext.Provider>
        </div>
      )}
    </div>
  )
}

/** A link inside an OriginMenu; choosing it closes the menu. */
export function MenuLink({ href, children, current, className = "" }: { href: string, children: ReactNode, current?: boolean, className?: string }) {
  const close = useContext(CloseContext)
  return (
    <Link href={href} className={`tt-menu__item ${className}`} aria-current={current ? "page" : undefined} onClick={close}>
      {children}
    </Link>
  )
}

/** A button inside an OriginMenu; it closes the menu after onClick. */
export function MenuButton({ children, onClick, className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const close = useContext(CloseContext)
  return (
    <button type="button" {...rest} className={`tt-menu__item ${className}`} onClick={event => { onClick?.(event); close() }}>
      {children}
    </button>
  )
}

export function MenuSeparator() { return <div role="separator" className="tt-menu__sep" /> }
export function MenuLabel({ children }: { children: ReactNode }) { return <div className="tt-menu__label">{children}</div> }
