import { Suspense } from "react"
import { notFound } from "next/navigation"
import { RESALE_ENABLED, PRIMARY_TICKETING_ENABLED } from "@/lib/features"
import { MarketSkeleton } from "@/components/home/MarketSkeleton"
import { renderMarket } from "./Market"
export { generateMetadata } from "./Market"

export const dynamic = "force-dynamic"

async function Market(props: PageProps<"/resale">) {
  return renderMarket(props)
}

// The masthead-and-rows skeleton shows straight away; the listings stream in
// and rise out of it (TicketBoard staggers its rows).
export default function ResalePage(props: PageProps<"/resale">) {
  // Checked before streaming starts so the page still answers 404.
  if (!RESALE_ENABLED && PRIMARY_TICKETING_ENABLED) notFound()
  return (
    <Suspense fallback={<MarketSkeleton />}>
      <Market {...props} />
    </Suspense>
  )
}
