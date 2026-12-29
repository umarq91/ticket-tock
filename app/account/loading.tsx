// Shaped like the account page (title, chips, name and email, rows).

import { useTranslations } from "next-intl"

import { Skeleton } from "@/components/motion"
import { Page } from "@/components/ui/Page"

export default function AccountLoading() {
  const t = useTranslations("Loading")

  return (
    <Page>
      <div role="status" aria-live="polite" aria-label={t("ariaLabel")}>
        <span className="sr-only">{t("title")}</span>
        <div className="pb-6 pt-4 lg:pb-8 lg:pt-6">
          <Skeleton className="h-10 w-[min(20rem,80%)]" />
          <div className="mt-3 flex gap-2">
            <Skeleton className="h-7 w-40 rounded-full" />
            <Skeleton className="h-7 w-32 rounded-full" />
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Skeleton className="h-20 rounded-md" />
          <Skeleton className="h-20 rounded-md" />
        </div>
        <Skeleton className="mt-5 h-11 w-36 rounded-md" />
        <div className="mt-10 divide-y divide-line border-y border-line">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="flex min-h-14 items-center">
              <Skeleton className="h-4 w-48" />
            </div>
          ))}
        </div>
      </div>
    </Page>
  )
}
