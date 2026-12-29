// app/not-found.tsx

import Link from "next/link"
import { getTranslations } from "next-intl/server"

import { Page, PageHeader } from "@/components/ui/Page"
import { PRIMARY_TICKETING_ENABLED } from "@/lib/features"

export default async function NotFound() {
  const [t, ui, shell] = await Promise.all([
    getTranslations("NotFound"),
    getTranslations("UiDiscovery"),
    getTranslations("UiShell.error"),
  ])

  return (
    <Page width="narrow" className="min-h-[60vh] sm:pt-12">
      <PageHeader title={t("title")} description={t("description")} />
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link href="/" className="tt-primary">{ui("browse")}</Link>
        {PRIMARY_TICKETING_ENABLED && (
          <Link href="/events" className="tt-secondary">{t("browseEvents")}</Link>
        )}
        <Link href="/support" className="tt-secondary">{shell("contactSupport")}</Link>
      </div>
    </Page>
  )
}
