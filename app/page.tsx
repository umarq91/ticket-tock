
import { Suspense } from "react"
import { PRIMARY_TICKETING_ENABLED } from "@/lib/features"
import { renderMarket } from "./resale/Market"
import { getLocale } from "next-intl/server"

import { getPublicHomeEvents } from "@/lib/events/getPublicHomeEvents"
import { HomeEventDiscovery } from "@/components/events/HomeEventDiscovery"
import { TicketTockLandingHero } from "@/components/home/TicketTockLandingHero"
import { TockTradeHomeRow } from "@/components/resale/TockTradeHomeRow"
import { getPromoterContactUrl } from "@/lib/promoterContact"
import { APP_STORE_URL, GOOGLE_PLAY_URL } from "@/lib/appStores"
import { Skeleton } from "@/components/motion"
import { MarketSkeleton } from "@/components/home/MarketSkeleton"

export const dynamic = "force-dynamic"

function getStoreUrl(
  value: string | undefined,
  allowedHost: string,
) {
  if (!value?.trim()) {
    return null
  }

  try {
    const url = new URL(value.trim())

    if (
      url.protocol !== "https:" ||
      url.hostname !== allowedHost
    ) {
      return null
    }

    return url.toString()
  } catch {
    return null
  }
}

// The events come from the database, so they load in the background: the hero
// shows straight away instead of a full-page loading screen, which made many
// visitors from ads leave before they saw anything.
async function HomeEventsSection({
  locale,
}: {
  locale: string
}) {
  const events = await getPublicHomeEvents({
    locale,
    limit: 48,
  })

  return <HomeEventDiscovery events={events} />
}

function HomeEventsPlaceholder() {
  return (
    <div
      aria-hidden="true"
      className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8"
    >
      <Skeleton className="h-9 w-56" />
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="rounded-[10px] border border-line bg-surface p-3">
            <Skeleton className="aspect-[16/10] w-full rounded-md" />
            <Skeleton className="mt-4 h-3 w-24" />
            <Skeleton className="mt-3 h-6 w-3/4" />
            <Skeleton className="mt-3 h-3.5 w-1/2" />
          </div>
        ))}
      </div>
    </div>
  )
}

async function LandingMarket({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  return renderMarket({ searchParams, landing: true })
}

export default async function HomePage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  if (!PRIMARY_TICKETING_ENABLED) {
    return (
      <Suspense fallback={<MarketSkeleton landing />}>
        <LandingMarket searchParams={searchParams} />
      </Suspense>
    )
  }

  const locale = await getLocale()

  const googlePlayUrl = getStoreUrl(
    GOOGLE_PLAY_URL,
    "play.google.com",
  )

  const appStoreUrl = getStoreUrl(
    APP_STORE_URL,
    "apps.apple.com",
  )

  const promoterContactUrl = getPromoterContactUrl()

  return (
    <main className="min-h-screen tt-stage text-white">
      <TicketTockLandingHero
        googlePlayUrl={googlePlayUrl}
        appStoreUrl={appStoreUrl}
        promoterContactUrl={promoterContactUrl}
      />

      <section
        id="explorar-eventos"
        className="scroll-mt-24 bg-transparent"
      >
        <Suspense fallback={<HomeEventsPlaceholder />}>
          <HomeEventsSection locale={locale} />
        </Suspense>
      </section>

      {/* TockTrade: the next resale tickets (hidden when none are listed). */}
      <Suspense fallback={null}>
        <TockTradeHomeRow locale={locale} />
      </Suspense>
    </main>
  )
}
