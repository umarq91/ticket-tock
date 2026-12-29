import { useTranslations } from "next-intl"
import { Skeleton, SkeletonText } from "@/components/motion"

// Shaped like the event page: the show and the receipt.
export default function Loading() {
  const t = useTranslations("UiDiscovery.loading")
  return (
    <main role="status" aria-live="polite" aria-label={t("label")} className="mx-auto w-full max-w-7xl px-4 pb-20 pt-5 sm:px-6 lg:px-8">
      <div className="flex min-h-11 items-center justify-between">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-5 w-24" />
      </div>
      <div className="mt-2 grid grid-cols-1 items-start gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="rounded-[12px] border border-line bg-black p-5 sm:p-8 lg:py-12">
          <Skeleton className="h-[clamp(2.4rem,5.4vw,4.9rem)] w-[min(32rem,85%)]" />
          <SkeletonText lines={2} className="mt-5 max-w-sm" />
        </div>
        <div className="tt-card p-5 sm:p-6">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="mt-2 h-6 w-3/4" />
          <div className="my-4 grid gap-3 border-y border-dashed border-white/20 py-4">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
          <Skeleton className="h-[46px] w-full rounded-md" />
          <SkeletonText lines={2} className="mt-4" />
        </div>
      </div>
      <span className="sr-only">{t("label")}</span>
    </main>
  )
}
