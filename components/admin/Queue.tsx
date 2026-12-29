// The parts every staff queue shares: the number waiting in the title, rows
// that open to the evidence and one decision, and one date format.

import type { ReactNode } from "react"
import { ArrowUpRight } from "lucide-react"
import { useTranslations } from "next-intl"

import { Expandable } from "@/components/motion"

/** Same look as LocalDateTime. Add the venue's timeZone for event times. */
export const STAFF_DATE = {
  day: "numeric", month: "short", year: "numeric",
  hour: "numeric", minute: "2-digit", timeZoneName: "short",
} as const

/** `more`: the list was cut off, so there may be more than `count`. */
export function QueueTitle({ children, count, more }: { children: ReactNode, count: number, more?: boolean }) {
  return (
    <>
      {children}
      {count > 0 && <> <span className="tt-mono text-2xl text-warning">{count}{more && "+"}</span></>}
    </>
  )
}

/** One item: what it is when closed, the evidence and the decision when open. */
export function QueueItem({ title, chips, details, amountLabel, amount, defaultOpen, children }: {
  title: ReactNode
  chips?: ReactNode
  details?: ReactNode
  amountLabel?: ReactNode
  amount?: ReactNode
  defaultOpen?: boolean
  children: ReactNode
}) {
  return (
    <article className="tt-card min-w-0 [overflow-wrap:anywhere]">
      <Expandable
        defaultOpen={defaultOpen}
        summaryClassName="rounded-[12px] px-4 py-4 hover:bg-white/5 sm:px-6"
        bodyClassName="space-y-5 border-t border-line p-4 sm:p-6"
        summary={
          <span className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <span className="min-w-0 flex-1 basis-56">
              {chips && <span className="mb-2 flex flex-wrap gap-2">{chips}</span>}
              <span className="block text-lg font-bold leading-snug text-white">{title}</span>
              {details && <span className="mt-1 block text-sm leading-6 text-muted">{details}</span>}
            </span>
            {amount && (
              <span className="shrink-0 sm:text-right">
                <span className="block text-xs text-muted">{amountLabel}</span>
                <span className="tt-stat-value text-xl text-white">{amount}</span>
              </span>
            )}
          </span>
        }
      >
        {children}
      </Expandable>
    </article>
  )
}

/** Label and value pairs. Items without a value to show are left out. */
export function Facts({ items }: { items: ({ label: string, value: ReactNode } | false | null | undefined)[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
      {items.map(item => item && (
        <div key={item.label} className="min-w-0">
          <dt className="text-muted">{item.label}</dt>
          <dd className="mt-0.5 font-semibold text-white">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Opens a private file in a new tab. */
export function EvidenceLink({ href, children, className = "tt-secondary" }: { href: string, children: ReactNode, className?: string }) {
  const t = useTranslations("UiAdmin.queue")
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children} <ArrowUpRight aria-label={t("newTab")} className="inline size-4 shrink-0" />
    </a>
  )
}
