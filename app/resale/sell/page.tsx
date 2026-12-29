import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, ArrowUpRight, Info } from "lucide-react"
import { getLocale, getTranslations } from "next-intl/server"

import { auth } from "@/auth"
import { requireCurrentUser } from "@/lib/auth/requireCurrentUser"
import { EXTERNAL_RESALE_ENABLED, PRIMARY_TICKETING_ENABLED } from "@/lib/features"
import { isOtherAppOnSaleWindow } from "@/lib/commerce/otherAppCutoffs"
import { listingTimeZone, RESALE_COUNTRIES, resaleCurrency } from "@/lib/commerce/resaleMarkets"
import { getSellerConnectState } from "@/lib/commerce/resaleSellerConnect"
import { SellerPayoutSetup } from "@/components/resale/SellerPayoutSetup"
import {
  OwnTicketListings,
  type OwnTicketListing,
  TicketmasterSellerForm,
} from "@/components/resale/TicketmasterSellerForm"
import { ActionTicket, ticketActionClass } from "@/components/ui/ActionTicket"
import { DetailsGroup, DetailsRow, Page, PageHeader } from "@/components/ui/Page"
import { sellerCopy } from "@/components/resale/sellerCopy"
import ExternalResaleListing from "@/models/ExternalResaleListing"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = sellerCopy(await getLocale())
  return { title: t.title, robots: { index: false, follow: false } }
}

export default async function SellTicketPage() {
  const locale = await getLocale()
  const t = sellerCopy(locale)
  const ui = await getTranslations("UiSelling")
  // The preview must never read the database or enable seller writes when the
  // marketplace flag is disabled.
  const session = EXTERNAL_RESALE_ENABLED ? await auth() : null
  const user = session?.user?.id ? await requireCurrentUser() : null
  const countryNames = new Intl.DisplayNames([locale], { type: "region" })
  const countries = RESALE_COUNTRIES
    .map(code => ({ code, name: countryNames.of(code) ?? code }))
    .sort((a, b) => a.name.localeCompare(b.name, locale))
  const [connect, rows] = user
    ? await Promise.all([
      user.emailVerified ? getSellerConnectState(user.id, { refresh: true }) : null,
      ExternalResaleListing.find({ sellerId: user.id })
        .select("_id status event.name event.category event.startsAt event.timeZone event.endsAt platform deliveryMethod ticketLabel listingPrice currency verification.reason verification.status removal.reason")
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
    ])
    : [null, []] as const
  const payable = countries.filter(({ code }) =>
    connect?.ready && resaleCurrency(code) === connect.currency)
  const listings: OwnTicketListing[] = rows.map(listing => ({
    id: listing._id.toString(),
    status: listing.status,
    eventName: listing.event.name,
    category: listing.event.category ?? "other",
    startsAt: listing.event.startsAt.toISOString(),
    timeZone: listingTimeZone(listing.event),
    ticketLabel: listing.ticketLabel,
    listingPrice: listing.listingPrice,
    currency: listing.currency,
    reason: listing.removal?.reason ?? listing.verification?.reason ?? null,
    expired: listing.status === "active" && !isOtherAppOnSaleWindow(listing.deliveryMethod, listing.event.startsAt, new Date()),
    hidden: listing.status === "active" && !PRIMARY_TICKETING_ENABLED && (listing.platform !== "ticketmaster" || listing.deliveryMethod !== "platform_transfer" || listing.verification?.status !== "approved" || !listing.event.endsAt),
  }))

  const ready = Boolean(connect?.ready)
  const details = <SellingDetails />

  return (
    <Page width="wide">
      <nav className="flex flex-wrap items-center justify-between gap-x-4">
        <Link href="/resale" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-white/80 hover:text-white">
          <ArrowLeft className="size-4 text-lime" />{t.market}
        </Link>
        {listings.length > 0 && (
          <a href="#my-listings" className="ml-auto inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-lime lg:hidden">
            {t.myListings} ({listings.length})
          </a>
        )}
        {user && (
          <Link href="/resale/other-app-tickets" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:text-lime">
            {t.orders}<ArrowUpRight className="size-4 text-lime" />
          </Link>
        )}
      </nav>
      <PageHeader title={t.title} description={t.subtitle} />

      {/* One next step at a time: sign in, verify, set up payouts, then list. */}
      {!EXTERNAL_RESALE_ENABLED ? null : !user ? (
        <ActionTicket title={ui("gate.signinTitle")} body={ui("gate.signinBody")}>
          <Link href="/signin?callbackUrl=%2Fresale%2Fsell" className={`tt-secondary ${ticketActionClass}`}>{t.signin}</Link>
          <Link href="/signup?callbackUrl=%2Fresale%2Fsell" className="inline-flex min-h-11 items-center justify-center text-base font-bold underline underline-offset-4">{t.signup}</Link>
        </ActionTicket>
      ) : !user.emailVerified ? (
        <ActionTicket title={ui("gate.verifyTitle")} body={t.verify}>
          <Link href="/account" className={`tt-secondary ${ticketActionClass}`}>{t.account}</Link>
        </ActionTicket>
      ) : (
        <SellerPayoutSetup locale={locale} countries={countries} connect={connect} />
      )}

      {!EXTERNAL_RESALE_ENABLED || ready ? (
        <div className="mt-8 grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-12">
          <div className="min-w-0">
            {!EXTERNAL_RESALE_ENABLED
              ? <TicketmasterSellerForm locale={locale} countries={countries} preview />
              : payable.length > 0 && <TicketmasterSellerForm locale={locale} countries={payable} />}
          </div>
          <div className="min-w-0 space-y-10">
            {!EXTERNAL_RESALE_ENABLED && (
              <p className="flex items-start gap-3 border-l-2 border-lime bg-surface p-4 text-sm leading-6 text-white/90">
                <Info className="mt-0.5 size-5 shrink-0 text-lime" />{t.preview}
              </p>
            )}
            {listings.length > 0 && <OwnTicketListings listings={listings} locale={locale} />}
            {details}
          </div>
        </div>
      ) : listings.length > 0 ? (
        <div className="mt-10 grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-12">
          <div className="min-w-0 lg:order-2"><OwnTicketListings listings={listings} locale={locale} /></div>
          {details}
        </div>
      ) : (
        <div className="mt-10">{details}</div>
      )}
    </Page>
  )
}

// Good to know, but not needed to take the next step: closed until asked for.
async function SellingDetails() {
  const ui = await getTranslations("UiSelling")

  return (
    <DetailsGroup>
      <DetailsRow title={ui("how.title")}>
        <ol className="grid gap-x-8 gap-y-6 grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))]">
          {(["review", "sale", "transfer", "payout"] as const).map((key, index) => (
            <li key={key}>
              <p className="flex items-baseline gap-2 font-bold text-white">
                <span className="tt-mono text-sm text-lime">{index + 1}</span>{ui(`how.${key}Title`)}
              </p>
              <p className="mt-1 text-sm leading-6 text-muted">{ui(`how.${key}Body`)}</p>
            </li>
          ))}
        </ol>
      </DetailsRow>
      <DetailsRow title={ui("faq.title")}>
        <dl className="grid gap-x-8 gap-y-6 grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))]">
          {(["price", "withdraw", "late", "excluded", "fees"] as const).map(key => (
            <div key={key}>
              <dt className="font-bold text-white">{ui(`faq.${key}Q`)}</dt>
              <dd className="mt-1 text-sm leading-6 text-muted">{ui(`faq.${key}A`)}</dd>
            </div>
          ))}
        </dl>
      </DetailsRow>
    </DetailsGroup>
  )
}
