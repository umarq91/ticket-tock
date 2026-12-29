"use client"

import { ChevronDown } from "lucide-react"
import { useTranslations } from "next-intl"
import { Children, useEffect, useId, useState, type ReactNode } from "react"

/** Animates open/closed height with grid rows (no measuring). */
export function Collapse({ open, children, className = "", id }: { open: boolean, children: ReactNode, className?: string, id?: string }) {
  const [animating, setAnimating] = useState(false)
  const [mounted, setMounted] = useState(open)
  const [previous, setPrevious] = useState(open)
  // Adjust state while rendering when `open` flips (no effect round-trip).
  if (previous !== open) {
    setPrevious(open)
    setAnimating(true)
    if (open) setMounted(true)
  }
  useEffect(() => {
    if (!animating) return
    const timer = setTimeout(() => { setAnimating(false); if (!open) setMounted(false) }, 440)
    return () => clearTimeout(timer)
  }, [animating, open])
  return (
    <div id={id} className={`tt-collapse ${className}`} data-open={open} data-animating={animating} inert={!open || undefined}>
      <div>{(open || mounted) && children}</div>
    </div>
  )
}

/**
 * A section with a header that toggles a smoothly expanding body.
 * Use for details that most people skip: fees, history, fine print.
 */
export function Expandable({ summary, children, defaultOpen = false, className = "", summaryClassName = "", bodyClassName = "", meta }: {
  summary: ReactNode
  children: ReactNode
  defaultOpen?: boolean
  className?: string
  summaryClassName?: string
  bodyClassName?: string
  /** Shown at the right of the header, e.g. a count or total. */
  meta?: ReactNode
}) {
  const id = useId()
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(value => !value)}
        className={`flex w-full items-center justify-between gap-3 py-3 text-left ${summaryClassName}`}
      >
        <span className="min-w-0 flex-1">{summary}</span>
        {meta && <span className="shrink-0 text-sm text-muted">{meta}</span>}
        <ChevronDown aria-hidden className="tt-chevron h-4 w-4 shrink-0 text-muted" />
      </button>
      <Collapse open={open} id={id}><div className={bodyClassName}>{children}</div></Collapse>
    </div>
  )
}

/**
 * Shows the first `limit` children; the rest wait behind a "Show N more"
 * button and expand with a staggered reveal. Pass list items as children.
 */
export function ShowMore({ children, limit = 4, className = "", as: Tag = "div", moreLabel, lessLabel, buttonClassName = "" }: {
  children: ReactNode
  limit?: number
  className?: string
  as?: "div" | "ul" | "ol"
  moreLabel?: (count: number) => ReactNode
  lessLabel?: ReactNode
  buttonClassName?: string
}) {
  const t = useTranslations("Motion")
  const id = useId()
  const [open, setOpen] = useState(false)
  const items = Children.toArray(children)
  const rest = items.length - limit
  if (rest <= 0) return <Tag className={className}>{items}</Tag>
  return (
    <>
      <Tag className={className}>{items.slice(0, limit)}</Tag>
      <Collapse open={open} id={id}>
        <Tag className={`${className} tt-stagger`}>{items.slice(limit)}</Tag>
      </Collapse>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)} className={`tt-expand-trigger mt-2 ${buttonClassName}`}>
        {open ? (lessLabel ?? t("showLess")) : (moreLabel?.(rest) ?? t("showMore", { count: rest }))}
        <ChevronDown aria-hidden className="tt-chevron h-4 w-4" />
      </button>
    </>
  )
}
