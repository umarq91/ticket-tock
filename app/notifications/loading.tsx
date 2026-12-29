// Shaped like the notifications page (eyebrow, headline, tabs, rows by day)
// so the real page hands off into the same places.

import { useTranslations } from "next-intl"

import { Skeleton, SkeletonText } from "@/components/motion"

export default function Loading() {
  const t = useTranslations("NotificationsUi")

  return (
    <main role="status" aria-live="polite" aria-label={t("loading")} className="min-h-[calc(100vh-4rem)] bg-background">
      <span className="sr-only">{t("loading")}</span>
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="mt-4 h-12 w-[min(24rem,85%)] sm:h-14" />
        <Skeleton className="mt-4 h-4 w-[min(32rem,100%)]" />
        <Skeleton className="mt-8 h-12 w-[min(21rem,100%)] rounded-full" />
        <Skeleton className="mt-8 h-4 w-20" />
        <div className="mt-3 divide-y divide-line border-y border-line">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="flex items-start gap-4 px-3 py-4">
              <Skeleton className="mt-2 h-3 w-14 max-sm:hidden" />
              <Skeleton className="size-9 shrink-0" />
              <div className="flex-1"><SkeletonText lines={2} /></div>
            </div>
          ))}
        </div>
      </div>
    </main>
  )
}
