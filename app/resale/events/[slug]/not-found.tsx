import Link from "next/link"
import { getTranslations } from "next-intl/server"
import { Page, PageHeader } from "@/components/ui/Page"

export default async function UnavailableEvent() {
  const [b, ui] = await Promise.all([getTranslations("NightBoard"), getTranslations("UiDiscovery")])
  return (
    <Page width="narrow">
      <PageHeader title={b("soldOut")} description={b("inactive")} />
      <Link className="tt-primary" href="/resale">{ui("browse")}</Link>
    </Page>
  )
}
