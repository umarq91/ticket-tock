"use client"

import Link from "next/link"
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react"

export interface TabPillItem {
  value: string
  label: ReactNode
  /** Render the tab as a link (navigation tabs). Without it, a button. */
  href?: string
  count?: number
  icon?: ReactNode
}

/**
 * Segmented tabs with a lime pill that glides to the selected tab, and a faint
 * pill that follows the pointer. Link tabs mark the current one with
 * aria-current; button tabs act as a tablist and call onChange.
 */
export function TabPill({ items, value, onChange, label, className = "", size = "md" }: {
  items: TabPillItem[]
  value: string
  onChange?: (value: string) => void
  label: string
  className?: string
  size?: "sm" | "md"
}) {
  const root = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const [pill, setPill] = useState({ x: 0, w: 0 })
  const [hover, setHover] = useState<{ x: number, w: number } | null>(null)

  const measure = useCallback((element: HTMLElement | null) => {
    if (!element || !root.current) return null
    return { x: element.offsetLeft, w: element.offsetWidth }
  }, [])

  useLayoutEffect(() => {
    const node = root.current
    if (!node) return
    const place = () => {
      const active = node.querySelector<HTMLElement>("[data-active=true]")
      const next = measure(active)
      if (next) setPill(next)
      active?.scrollIntoView?.({ block: "nearest", inline: "nearest" })
    }
    place()
    const frame = requestAnimationFrame(() => setReady(true))
    const observer = new ResizeObserver(place)
    observer.observe(node)
    return () => { cancelAnimationFrame(frame); observer.disconnect() }
  }, [value, items.length, measure])

  const isLinks = items.some(item => item.href)
  const tabClass = `tt-tabs__tab ${size === "sm" ? "!min-h-[32px] !px-3 !py-1 !text-xs" : ""}`

  return (
    <div
      ref={root}
      role={isLinks ? undefined : "tablist"}
      aria-label={label}
      className={`tt-tabs ${className}`}
      data-ready={ready}
      data-hovering={Boolean(hover)}
      onPointerLeave={() => setHover(null)}
    >
      <span aria-hidden className="tt-tabs__hover" style={{ "--x": `${hover?.x ?? pill.x}px`, "--w": `${hover?.w ?? pill.w}px` } as React.CSSProperties} />
      <span aria-hidden className="tt-tabs__pill" style={{ "--x": `${pill.x}px`, "--w": `${pill.w}px` } as React.CSSProperties} />
      {items.map(item => {
        const active = item.value === value
        const content = (
          <>
            {item.icon}
            {item.label}
            {item.count !== undefined && <span className="tt-tabs__count tabular-nums">{item.count}</span>}
          </>
        )
        const common = {
          className: tabClass,
          "data-active": active,
          onPointerEnter: (event: React.PointerEvent<HTMLElement>) => setHover(measure(event.currentTarget)),
        }
        return item.href ? (
          <Link key={item.value} href={item.href} prefetch={false} aria-current={active ? "page" : undefined} {...common}>{content}</Link>
        ) : (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange?.(item.value)}
            onKeyDown={event => {
              if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return
              const index = items.findIndex(entry => entry.value === value)
              const next = items[(index + (event.key === "ArrowRight" ? 1 : -1) + items.length) % items.length]
              onChange?.(next.value)
              requestAnimationFrame(() => root.current?.querySelector<HTMLElement>("[data-active=true]")?.focus())
            }}
            {...common}
          >
            {content}
          </button>
        )
      })}
    </div>
  )
}
