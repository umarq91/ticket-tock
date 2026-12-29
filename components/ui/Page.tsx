// The frame every page shares (design-system.md, "Page pattern"). No hooks:
// works in server and client components.

import Link from "next/link"
import { ArrowLeft, type LucideIcon } from "lucide-react"
import type { ReactNode } from "react"

import { Expandable } from "@/components/motion"

const widths = { wide: "max-w-7xl", default: "max-w-5xl", narrow: "max-w-2xl" }

/** wide: boards and tables. default: most pages. narrow: a single form. */
export function Page({ width = "default", className = "", children }: {
  width?: keyof typeof widths
  className?: string
  children: ReactNode
}) {
  return <main className={`mx-auto w-full ${widths[width]} px-4 pb-20 pt-5 sm:px-6 lg:px-8 ${className}`}>{children}</main>
}

/** Where am I, in one title and at most one sentence, and the main action. */
export function PageHeader({ back, title, description, meta, action }: {
  back?: { href: string, label: string }
  title: ReactNode
  description?: ReactNode
  /** Status chips, under the title. */
  meta?: ReactNode
  /** One tt-primary, plus at most one tt-secondary. */
  action?: ReactNode
}) {
  return (
    <>
      {back && <BackLink {...back} />}
      <header className="flex flex-col gap-5 pb-6 pt-4 sm:flex-row sm:items-end sm:justify-between lg:pb-8 lg:pt-6">
        <div className="min-w-0">
          <h1 className="tt-display text-balance text-4xl leading-[1.08] text-white">{title}</h1>
          {description && <p className="mt-2 max-w-2xl text-base leading-6 text-muted">{description}</p>}
          {meta && <div className="mt-3 flex flex-wrap gap-2">{meta}</div>}
        </div>
        {action && <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center">{action}</div>}
      </header>
    </>
  )
}

export function BackLink({ href, label }: { href: string, label: string }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-white/80 hover:text-white">
      <ArrowLeft aria-hidden className="size-4 text-lime" />{label}
    </Link>
  )
}

/** Section title inside a page. */
export function SectionTitle({ id, children, action }: { id?: string, children: ReactNode, action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h2 id={id} className="tt-display text-2xl leading-tight text-white sm:text-3xl">{children}</h2>
      {action}
    </div>
  )
}

/** Up to four numbers that help decide what to do. Link them when they lead somewhere. */
export function Stats({ items, className = "" }: {
  items: { label: string, value: ReactNode, tone?: "lime" | "warning" | "danger", href?: string }[]
  className?: string
}) {
  const tones = { lime: "text-lime", warning: "text-warning", danger: "text-danger" }
  return (
    <dl className={`grid gap-px overflow-hidden rounded-[12px] border border-line bg-line grid-cols-[repeat(auto-fit,minmax(min(50%-1px,9rem),1fr))] ${className}`}>
      {items.map(({ label, value, tone, href }) => (
        <div key={label} className="relative min-w-0 bg-surface p-4">
          <dt className="text-xs font-semibold text-muted">
            {href ? <Link href={href} className="after:absolute after:inset-0 hover:text-white hover:underline">{label}</Link> : label}
          </dt>
          <dd className={`tt-stat-value mt-1 break-words text-2xl ${tone ? tones[tone] : "text-white"}`}>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Nothing here yet: what will be, and the one way to get there. */
export function EmptyState({ icon: Icon, title, description, action }: {
  icon?: LucideIcon
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-start gap-5 rounded-[14px] border border-dashed border-[#636468] p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
      <div className="flex min-w-0 items-start gap-4">
        {Icon && <Icon aria-hidden className="mt-0.5 size-6 shrink-0 text-lime" />}
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-white">{title}</h2>
          {description && <p className="mt-1 max-w-xl text-sm leading-6 text-muted">{description}</p>}
        </div>
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-3">{action}</div>}
    </div>
  )
}

/** Holds DetailsRow items: good to know, but not needed for the next step. */
export function DetailsGroup({ children, className = "" }: { children: ReactNode, className?: string }) {
  return <div className={`min-w-0 divide-y divide-line border-y border-line ${className}`}>{children}</div>
}

export function DetailsRow({ title, meta, defaultOpen, children }: {
  title: ReactNode
  meta?: ReactNode
  defaultOpen?: boolean
  children: ReactNode
}) {
  return (
    <Expandable defaultOpen={defaultOpen} meta={meta} summaryClassName="min-h-14" bodyClassName="pb-6 pt-1 text-sm leading-6 text-muted"
      summary={<span className="text-base font-bold text-white">{title}</span>}>
      {children}
    </Expandable>
  )
}
