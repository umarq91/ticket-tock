// app/loading.tsx
//
// For pages without a loading.tsx of their own: a title, a line of text and
// rows, like the shared Page frame.

import { useTranslations } from "next-intl"

import { Skeleton, SkeletonText } from "@/components/motion"

export default function Loading() {
  const t = useTranslations("Loading")

  return (
    <main
      role="status"
      aria-live="polite"
      aria-label={t("ariaLabel")}
      className="mx-auto min-h-[calc(100vh-4rem)] w-full max-w-5xl px-4 pb-20 pt-9 sm:px-6 lg:px-8 lg:pt-11"
    >
      <span className="sr-only">{t("title")}</span>
      <Skeleton className="h-10 w-[min(20rem,80%)]" />
      <SkeletonText lines={1} className="mt-3 max-w-lg" />
      <div className="mt-8 grid gap-3">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="flex items-center gap-4 rounded-[12px] border border-line p-4">
            <Skeleton className="size-14 shrink-0 rounded-md" />
            <SkeletonText lines={2} className="flex-1" />
          </div>
        ))}
      </div>
    </main>
  )
}
