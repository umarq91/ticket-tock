"use client"

import { SlidersHorizontal } from "lucide-react"
import { useId, useState, type ReactNode } from "react"

/**
 * Sort, budget and city. On phones and tablets they wait behind one button so
 * tickets stay on the first screen; on a computer they are always in view.
 */
export function FilterFold({ label, count, rail, children }: {
  label: string
  /** Filters inside the fold that are in use. */
  count: number
  /** Shares the button's line. */
  rail: ReactNode
  children: ReactNode
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  return (
    <>
      <div className="flex items-center gap-2">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}
          className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-bold text-white transition-colors hover:border-white/50 aria-expanded:border-lime lg:hidden">
          <SlidersHorizontal aria-hidden className="size-4 text-lime" />{label}
          {count > 0 && <span className="grid size-5 place-items-center rounded-full bg-lime text-xs tabular-nums text-black">{count}</span>}
        </button>
        <div className="min-w-0 flex-1">{rail}</div>
      </div>
      <div id={id} className={open ? "" : "max-lg:hidden"}>{children}</div>
    </>
  )
}
