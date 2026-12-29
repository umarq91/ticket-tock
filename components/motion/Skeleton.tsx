import type { CSSProperties, ReactNode } from "react"

/** A shimmering placeholder block. Size it with className (h-*, w-*, rounded-*). */
export function Skeleton({ className = "", style }: { className?: string, style?: CSSProperties }) {
  return <span aria-hidden className={`tt-skeleton block ${className}`} style={style} />
}

/** Lines of text-shaped skeletons, the last one shorter. */
export function SkeletonText({ lines = 3, className = "" }: { lines?: number, className?: string }) {
  return (
    <span aria-hidden className={`grid gap-2 ${className}`}>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} className="h-3.5" style={{ width: index === lines - 1 ? "62%" : `${92 - index * 6}%` }} />
      ))}
    </span>
  )
}

/**
 * Wrap the real content that replaces a skeleton (e.g. a Suspense child) so it
 * rises out of a soft blur. With stagger, direct children follow one another.
 */
export function Handoff({ children, stagger = false, className = "", as: Tag = "div" }: {
  children: ReactNode
  stagger?: boolean
  className?: string
  as?: "div" | "ul" | "ol" | "section"
}) {
  return <Tag className={`${stagger ? "tt-stagger" : "tt-handoff"} ${className}`}>{children}</Tag>
}
