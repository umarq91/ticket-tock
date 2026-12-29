// components/dashboard/DashboardSkeleton.tsx
//
// Loading placeholders for dashboard routes (used by their loading.tsx), in
// the frame of components/ui/Page.tsx: way back, title, then the work.
// `stats` adds a row of numbers for pages that open with one.

import { useTranslations } from "next-intl"
import type { ReactNode } from "react"

import { Skeleton, SkeletonText } from "@/components/motion"

type Variant = "queue" | "table" | "form"

const widths = { wide: "max-w-7xl", default: "max-w-5xl", narrow: "max-w-2xl" }

/** The shared frame. Pass the page's own shape as children. */
export function PageSkeleton({ width = "default", children }: { width?: keyof typeof widths, children: ReactNode }) {
  const t = useTranslations("Loading")

  return (
    <main
      role="status"
      aria-live="polite"
      aria-label={t("ariaLabel")}
      className={`mx-auto w-full ${widths[width]} px-4 pb-20 pt-5 sm:px-6 lg:px-8`}
    >
      <span className="sr-only">{t("title")}</span>
      <Skeleton className="h-11 w-32 rounded-md" />
      <div className="pb-6 pt-4 lg:pb-8 lg:pt-6">
        <Skeleton className="h-10 w-[min(20rem,85%)]" />
      </div>
      {children}
    </main>
  )
}

export function StatsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[12px] border border-line bg-line lg:grid-cols-4">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="bg-surface p-4">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="mt-3 h-7 w-24" />
        </div>
      ))}
    </div>
  )
}

export function RowsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="divide-y divide-line border-y border-line">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center justify-between gap-4 py-4">
          <SkeletonText lines={2} className="w-1/2" />
          <Skeleton className="h-6 w-20" />
        </div>
      ))}
    </div>
  )
}

export function DashboardSkeleton({ variant = "queue", stats = false }: { variant?: Variant, stats?: boolean }) {
  return (
    <PageSkeleton width={variant === "form" ? "narrow" : variant === "table" ? "wide" : "default"}>
      {stats && <div className="mb-8"><StatsSkeleton /></div>}

      {variant === "queue" && (
        <div className="space-y-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="rounded-[12px] border border-line p-5">
              <Skeleton className="h-6 w-28 rounded-full" />
              <Skeleton className="mt-3 h-5 w-2/3" />
              <SkeletonText lines={2} className="mt-3 max-w-md" />
            </div>
          ))}
        </div>
      )}

      {variant === "table" && <RowsSkeleton rows={8} />}

      {variant === "form" && (
        <div className="space-y-6">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index}>
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="mt-2 h-11 w-full rounded-md" />
            </div>
          ))}
          <Skeleton className="h-11 w-40 rounded-md" />
        </div>
      )}
    </PageSkeleton>
  )
}
