// Shaped like My tickets (eyebrow, headline, view tabs, next-up card, list)
// so the real page hands off into the same places.

import { useTranslations } from "next-intl"

import { Skeleton, SkeletonText } from "@/components/motion"

export default function Loading() {
  const t = useTranslations("Loading")

  return (
    <main role="status" aria-live="polite" aria-label={t("ariaLabel")} className="min-h-[calc(100vh-4rem)] bg-background">
      <span className="sr-only">{t("title")}</span>
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="mt-4 h-12 w-[min(26rem,80%)] sm:h-14" />
        <Skeleton className="mt-3 h-12 w-[min(18rem,60%)] sm:h-14" />
        <Skeleton className="mt-7 h-11 w-[min(24rem,100%)] rounded-full" />
        <div className="mt-7 border-y border-line">
          <Skeleton className="h-32 rounded-none sm:h-48" />
          <div className="space-y-3 py-5">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-10 w-3/4" />
            <SkeletonText lines={2} />
          </div>
        </div>
        <div className="mt-6 divide-y divide-line">
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="flex items-center gap-4 py-4">
              <Skeleton className="size-14 shrink-0 rounded-md" />
              <div className="flex-1"><SkeletonText lines={2} /></div>
            </div>
          ))}
        </div>
      </div>
    </main>
  )
}
