// app/error.tsx

"use client"

import Link from "next/link"
import { RotateCcw } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect } from "react"

import { Page, PageHeader } from "@/components/ui/Page"
import { EXTERNAL_RESALE_ENABLED, PRIMARY_TICKETING_ENABLED } from "@/lib/features"

interface ErrorPageProps {
  error: Error & {
    digest?: string
  }

  reset: () => void
}

export default function ErrorPage({
  error,
  reset,
}: ErrorPageProps) {
  const t = useTranslations("RouteError")
  const ui = useTranslations("UiShell.error")

  useEffect(() => {
    console.error(
      "Ticket-Tock route error:",
      error,
    )
  }, [error])

  const purchasesHref = PRIMARY_TICKETING_ENABLED
    ? "/tickets"
    : EXTERNAL_RESALE_ENABLED
      ? "/resale/other-app-tickets"
      : "/account"

  return (
    <Page width="narrow" className="min-h-[60vh] sm:pt-12">
      <PageHeader title={t("title")} description={t("description")} />
      <div className="flex flex-col gap-3 sm:flex-row">
        <button type="button" onClick={reset} className="tt-primary">
          <RotateCcw aria-hidden="true" className="size-4" />
          {t("tryAgain")}
        </button>
        <Link href="/" className="tt-secondary">{t("returnHome")}</Link>
      </div>

      {/* Someone may have been paying: always in view. */}
      <div className="mt-8 border-t border-line pt-5 text-sm leading-6 text-muted">
        <p>{ui("tips.purchase")}</p>
        <div className="mt-1 flex flex-wrap gap-x-6">
          <Link href={purchasesHref} className="inline-flex min-h-11 items-center font-semibold text-lime hover:underline">{ui("viewPurchases")}</Link>
          <Link href="/support" className="inline-flex min-h-11 items-center font-semibold text-lime hover:underline">{ui("contactSupport")}</Link>
        </div>
        {error.digest && (
          <p className="tt-mono mt-2 text-xs">{t("reference", { digest: error.digest })}</p>
        )}
      </div>
    </Page>
  )
}
