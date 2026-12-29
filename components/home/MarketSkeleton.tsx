import { useTranslations } from "next-intl"
import { Skeleton, SkeletonText } from "@/components/motion"

/** One placeholder shaped like a TicketBoard row: print, time, event, price stub. */
export function TicketRowSkeleton() {
  return (
    <li className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-4 rounded-[10px] border border-line bg-surface p-4 md:grid-cols-[6rem_8rem_minmax(0,1fr)_11rem]">
      <Skeleton className="aspect-square w-full rounded-[5px]" />
      <span className="hidden gap-2 md:grid">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-8 w-24" />
      </span>
      <span className="grid gap-2.5">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-7 w-[min(22rem,90%)]" />
        <Skeleton className="h-3.5 w-40" />
      </span>
      <span className="col-span-2 grid justify-items-start gap-2 border-t border-dashed border-white/20 pt-3 md:col-span-1 md:h-full md:content-center md:justify-items-end md:border-t-0 md:border-l md:pt-0 md:pl-4">
        <Skeleton className="h-6 w-24" />
        <Skeleton className="h-3 w-12" />
      </span>
    </li>
  )
}

export function TicketListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <ul aria-hidden className="grid gap-4 py-5">
      {Array.from({ length: rows }, (_, index) => <TicketRowSkeleton key={index} />)}
    </ul>
  )
}

/** Suspense fallback for the market (/ and /resale): masthead, rails and ticket rows. */
export function MarketSkeleton({ landing = false }: { landing?: boolean }) {
  const t = useTranslations("UiDiscovery.loading")
  return (
    <main role="status" aria-live="polite" aria-label={t("label")} className="min-h-screen">
      <div className="bg-black">
        <div className={`mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 ${landing ? "py-6 sm:py-9" : "py-5 sm:py-7"}`}>
          <Skeleton className={landing ? "h-[clamp(2.95rem,6.5vw,5.65rem)] w-[min(38rem,90%)]" : "h-[clamp(2.4rem,4.9vw,3.8rem)] w-[min(22rem,80%)]"} />
          {landing ? (
            <>
              <SkeletonText lines={2} className="mt-3 max-w-md" />
              <span className="mt-5 flex gap-3">
                <Skeleton className="h-[46px] w-36 rounded-md" />
                <Skeleton className="h-[46px] w-32 rounded-md" />
              </span>
            </>
          ) : <Skeleton className="mt-2 h-4 w-56" />}
        </div>
      </div>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {landing && <Skeleton className="mt-6 h-9 w-56" />}
        <span className="grid gap-2 pt-4">
          <Skeleton className="h-12 w-full max-w-2xl rounded-full" />
          <Skeleton className="h-12 w-full max-w-xl rounded-full" />
          <Skeleton className="h-12 w-full max-w-4xl rounded-full max-lg:hidden" />
        </span>
        <TicketListSkeleton />
        <span className="sr-only">{t("label")}</span>
      </div>
    </main>
  )
}
