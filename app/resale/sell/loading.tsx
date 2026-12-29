// Shaped like the sell page (title, the ticket with the next step, collapsed
// details) so the real page hands off into the same places.

import { useTranslations } from "next-intl"

import { Skeleton } from "@/components/motion"

export default function Loading() {
  const t = useTranslations("Loading")

  return (
    <main role="status" aria-live="polite" aria-label={t("ariaLabel")} className="mx-auto w-full max-w-7xl px-4 pb-20 pt-5 sm:px-6 lg:px-8">
      <span className="sr-only">{t("title")}</span>
      <Skeleton className="h-11 w-32 rounded-md" />
      <div className="pb-6 pt-4 lg:pb-8 lg:pt-6">
        <Skeleton className="h-10 w-[min(28rem,90%)]" />
        <Skeleton className="mt-3 h-5 w-[min(34rem,100%)]" />
      </div>
      <Skeleton className="h-96 rounded-[14px] lg:h-72" />
      <Skeleton className="mt-3 h-16 rounded-[14px]" />
      <div className="mt-10 space-y-2">
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
      </div>
    </main>
  )
}
