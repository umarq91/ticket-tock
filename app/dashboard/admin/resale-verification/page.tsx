import { BadgeCheck } from "lucide-react"
import { resaleEventPath } from "@/lib/commerce/resaleEvent"
import { notFound } from "next/navigation"
import { getFormatter, getTranslations } from "next-intl/server"

import { ExternalResaleReviewActions } from "@/components/admin/ExternalResaleReviewActions"
import { EvidenceLink, Facts, QueueTitle, STAFF_DATE } from "@/components/admin/Queue"
import { Expandable } from "@/components/motion"
import { EmptyState, Page, PageHeader } from "@/components/ui/Page"
import { requireRole } from "@/lib/auth/requireCurrentUser"
import { EXTERNAL_RESALE_ENABLED } from "@/lib/features"
import { listingTimeZone } from "@/lib/commerce/resaleMarkets"
import { toMajorUnits } from "@/lib/pricing/currencyUnits"
import ExternalResaleListing from "@/models/ExternalResaleListing"
import User from "@/models/User"

export const dynamic = "force-dynamic"

export default async function AdminResaleVerificationPage() {
  if (!EXTERNAL_RESALE_ENABLED) notFound()
  await requireRole(["admin"])
  const categoryName = await getTranslations("NightBoard.categories")
  const ui = await getTranslations("UiDashboard.verification")
  const queue = await getTranslations("UiAdmin.queue")
  const back = await getTranslations("DashboardBack")
  const format = await getFormatter()

  const listings = await ExternalResaleListing.find({
    status: "pending_review",
    "verification.status": "pending",
  }).sort({ "event.startsAt": 1, createdAt: 1 }).limit(100).lean()
  const sellers = await User.find({
    _id: { $in: listings.map((listing) => listing.sellerId) },
  }).select("name email emailVerified accountStatus").lean()
  const sellersById = new Map(sellers.map((seller) => [seller._id.toString(), seller]))

  const groups = new Map<string, typeof listings>()
  for (const listing of listings) {
    const key = resaleEventPath({
      eventName: listing.event.name, venueName: listing.event.venueName,
      city: listing.event.city, startsAt: listing.event.startsAt.toISOString(),
    })
    const group = groups.get(key)
    if (group) group.push(listing)
    else groups.set(key, [listing])
  }

  return (
    <Page>
      <PageHeader
        back={{ href: "/dashboard", label: back("label") }}
        title={<QueueTitle count={listings.length} more={listings.length === 100}>{ui("title")}</QueueTitle>}
        description={listings.length === 100 ? ui("first100") : undefined}
      />
      {listings.length === 0 && (
        <EmptyState icon={BadgeCheck} title={queue("nothingWaiting")} description={ui("emptyBody")} />
      )}
      <div className="grid gap-5">
        {Array.from(groups, ([key, group]) => {
          const { event } = group[0]
          return (
            <section key={key} className="tt-card min-w-0 [overflow-wrap:anywhere]">
              <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 p-4 sm:px-6">
                <div className="min-w-0 flex-1 basis-56">
                  <time dateTime={event.startsAt.toISOString()} className="text-sm font-bold text-lime">
                    {format.dateTime(event.startsAt, { ...STAFF_DATE, timeZone: listingTimeZone(event) })}
                  </time>
                  <h2 className="mt-1 text-lg font-bold leading-snug text-white">{event.name}</h2>
                  <p className="mt-1 text-sm text-muted">{event.venueName} · {event.city}, {event.countryCode}</p>
                </div>
                {group.length > 1 && <span className="tt-chip" data-tone="warning">{ui("toReview", { count: group.length })}</span>}
              </header>
              {group.map(listing => {
                const id = listing._id.toString()
                const seller = sellersById.get(listing.sellerId.toString())
                const money = (amount: number) => format.number(toMajorUnits(amount, listing.currency), {
                  style: "currency", currency: listing.currency, currencyDisplay: "code",
                })
                const missing = <span className="text-danger">{ui("missing")}</span>
                return (
                  <Expandable
                    key={id}
                    defaultOpen={listings.length === 1}
                    className="border-t border-line"
                    summaryClassName="px-4 hover:bg-white/5 sm:px-6"
                    bodyClassName="space-y-5 border-t border-line p-4 sm:p-6"
                    summary={
                      <span className="grid items-center gap-x-4 gap-y-2 text-sm min-[420px]:grid-cols-2 sm:grid-cols-[1.3fr_1fr_1fr]">
                        <span><span className="block text-xs text-muted">{ui("seat")}</span><strong className="text-base">{listing.ticketLabel}</strong></span>
                        <span><span className="block text-xs text-muted">{ui("price")}</span><strong className="tt-mono text-base tabular-nums">{money(listing.listingPrice)}</strong></span>
                        <span>
                          <span className="block text-xs text-muted">{ui("seller")}</span>{seller?.name || ui("unknown")}
                          {!seller?.emailVerified && <span className="tt-chip ml-2" data-tone="warning"><span aria-hidden className="tt-dot" />{ui("emailUnverified")}</span>}
                        </span>
                      </span>
                    }
                    meta={<span className="hidden font-semibold text-lime sm:inline">{queue("review")}</span>}
                  >
                    <div>
                      <h3 className="text-lg font-bold">{ui("proofTitle")}</h3>
                      <p className="mt-1 text-sm leading-6 text-muted">{ui("proofBody")}</p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <EvidenceLink href={`/api/admin/external-resale-listings/${id}/evidence/ticketScreenshot`}>{ui("viewTicket")}</EvidenceLink>
                      <EvidenceLink href={`/api/admin/external-resale-listings/${id}/evidence/purchaseEvidence`}>{ui("viewReceipt")}</EvidenceLink>
                    </div>
                    <Facts items={[
                      { label: ui("orderNumber"), value: listing.platformOrderReference || missing },
                      { label: ui("originalPrice"), value: <span className="tt-mono tabular-nums">{money(listing.acquisitionPrice)}</span> },
                      { label: ui("sellerEmail"), value: <>{seller?.email || missing} <span className={`block font-normal ${seller?.emailVerified ? "text-muted" : "text-warning"}`}>{ui(seller?.emailVerified ? "emailVerified" : "emailUnverified")}</span></> },
                      { label: ui("category"), value: categoryName(listing.event.category ?? "other") },
                    ]} />
                    <ExternalResaleReviewActions listingId={id} timeZone={listingTimeZone(listing.event)} reviewedStartsAt={listing.event.startsAt.toISOString()} />
                  </Expandable>
                )
              })}
            </section>
          )
        })}
      </div>
    </Page>
  )
}
