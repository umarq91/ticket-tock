// Shaped like the order history (title, tabs, order rows) so the real page
// hands off into the same places.

import { useTranslations } from "next-intl"

import { Skeleton, SkeletonText } from "@/components/motion"

export default function Loading() {
  const t = useTranslations("Loading")

  return (
    <main role="status" aria-live="polite" aria-label={t("ariaLabel")} className="mx-auto w-full max-w-7xl px-4 pb-20 pt-5 sm:px-6 lg:px-8">
      <span className="sr-only">{t("title")}</span>
      <div className="flex justify-between gap-4">
        <Skeleton className="h-11 w-28 rounded-md" />
        <Skeleton className="h-11 w-28 rounded-md" />
      </div>
      <div className="pb-6 pt-4 lg:pb-8 lg:pt-6">
        <Skeleton className="h-10 w-[min(22rem,90%)]" />
        <Skeleton className="mt-3 h-5 w-[min(34rem,100%)]" />
      </div>
      <Skeleton className="h-11 w-64 rounded-full" />
      <Skeleton className="mt-8 h-8 w-32" />
      <div className="mt-4 grid gap-3">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="tt-card flex items-start gap-4 p-4 sm:p-6">
            <Skeleton className="size-12 shrink-0 rounded-md sm:size-14" />
            <div className="min-w-0 flex-1">
              <Skeleton className="h-6 w-2/3 max-w-sm" />
              <SkeletonText lines={2} className="mt-2 max-w-md" />
            </div>
            <Skeleton className="hidden h-12 w-32 sm:block" />
          </div>
        ))}
      </div>
    </main>
  )
}
