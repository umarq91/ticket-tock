// app/dashboard/admin/tocktrade/page.tsx
//
// Admin: every TockTrade ticket from another app, listed or sold, with who
// sold and bought it and where its money is. Links to the payout list and
// the problem reports. "Dates to check": listings whose start time is more
// than 1 hour off the event we know; their payouts wait for a decision here.

import type { Metadata } from "next"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { getFormatter, getTranslations } from "next-intl/server"

import { QueueFilters } from "@/components/admin/QueueFilters"
import { EvidenceLink, STAFF_DATE } from "@/components/admin/Queue"
import { Expandable } from "@/components/motion"
import { EmptyState, Page, PageHeader, SectionTitle, Stats } from "@/components/ui/Page"
import { ExternalDateCheckActions } from "@/components/admin/ExternalDateCheckActions"
import { ExternalResaleUnpublishAction } from "@/components/admin/ExternalResaleUnpublishAction"
import { requireCurrentUser } from "@/lib/auth/requireCurrentUser"
import { OTHER_APP_TIME_ZONE, otherAppPlatformName } from "@/lib/commerce/otherAppPlatforms"
import { resaleAutoPayoutsEnabled } from "@/lib/commerce/payExternalResaleSellers"
import { listingTimeZone } from "@/lib/commerce/resaleMarkets"
import { dbConnect } from "@/lib/dbConnect"
import { EXTERNAL_RESALE_ENABLED } from "@/lib/features"
import { toMajorUnits } from "@/lib/pricing/currencyUnits"
import ExternalResaleListing, { EXTERNAL_LISTING_STATUSES } from "@/models/ExternalResaleListing"
import ExternalResaleOrder, { EXTERNAL_ORDER_STATUSES } from "@/models/ExternalResaleOrder"
import User from "@/models/User"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminTockTrade")

  return { title: t("title"), robots: { index: false, follow: false } }
}

// Pending actions are amber and issues are red. Always show the text label.
const STATUS_TONES: Record<string, "lime" | "warning" | "danger" | undefined> = {
  pending_review: "warning",
  rejected: "danger",
  active: "lime",
  reserved: "warning",
  awaiting_transfer: "lime",
  transfer_sent: "warning",
  delivered: "warning",
  claim_open: "danger",
  payout_due: "lime",
  payout_processing: "warning",
}
const STATUS_STRONG = new Set(["sold", "paid_out"])

function StatusPill({ status, label }: { status: string; label: string }) {
  const tone = STATUS_TONES[status]

  return (
    <span className={`tt-chip whitespace-nowrap ${!tone && STATUS_STRONG.has(status) ? "text-white" : ""}`} data-tone={tone}>
      <span aria-hidden className="tt-dot" />
      {label}
    </span>
  )
}

const salesStatuses = EXTERNAL_ORDER_STATUSES.filter(status => status !== "expired")
const heldStatuses = ["awaiting_transfer", "transfer_sent", "delivered"] as const

export default async function AdminTockTradePage({ searchParams }: {
  searchParams: Promise<{ sales?: string; listings?: string; order?: string }>
}) {
  if (!EXTERNAL_RESALE_ENABLED) {
    notFound()
  }

  const admin = await requireCurrentUser()

  if (admin.role !== "admin") {
    redirect("/unauthorised")
  }

  const [t, format, ui] = await Promise.all([getTranslations("AdminTockTrade"), getFormatter(), getTranslations("UiDashboard.tocktrade")])
  const queue = await getTranslations("UiAdmin.queue")

  const [params, board, review] = await Promise.all([
    searchParams, getTranslations("NightBoard"), getTranslations("EventReview.statuses"),
  ])
  const salesFilter = params.sales === "held" ? "held" : salesStatuses.find(value => value === params.sales)
  // A notification links to one sale.
  const orderId = typeof params.order === "string" && /^[0-9a-f]{24}$/i.test(params.order) ? params.order : null
  const listingsFilter = EXTERNAL_LISTING_STATUSES.find(value => value === params.listings)
  function queueHref(section: "sales" | "listings", value: string) {
    const query = new URLSearchParams()
    const sales = section === "sales" ? value : salesFilter
    const listings = section === "listings" ? value : listingsFilter
    if (sales) query.set("sales", sales)
    if (listings) query.set("listings", listings)
    return `/dashboard/admin/tocktrade${query.size ? "?" + query : ""}#${section}`
  }

  await dbConnect()

  // Count the full queues independently of either filtered 200-row window.
  const [listings, orders, flagged, listed, heldCount, toPay, problems] = await Promise.all([
    ExternalResaleListing.find(listingsFilter ? { status: listingsFilter } : {}).sort({ createdAt: -1 }).limit(200).lean(),
    // Orders that were paid, or are being paid now (expired checkouts are noise).
    ExternalResaleOrder.find(orderId ? { _id: orderId } : {
      status: salesFilter === "held" ? { $in: [...heldStatuses] } : salesFilter ?? { $ne: "expired" },
    }).sort({ createdAt: -1 }).limit(200).lean(),
    ExternalResaleListing.find({ "dateCheck.status": "flagged" }).sort({ "event.startsAt": 1 }).limit(100).lean(),
    ExternalResaleListing.countDocuments({ status: "active" }),
    ExternalResaleOrder.countDocuments({ status: { $in: [...heldStatuses] } }),
    ExternalResaleOrder.countDocuments({ status: "payout_due" }),
    ExternalResaleOrder.countDocuments({ status: "claim_open" }),
  ])

  // Sales of each flagged listing whose payout is waiting for the check.
  const heldByFlag = new Map<string, number>()
  if (flagged.length > 0) {
    const held = await ExternalResaleOrder.find({
      listingId: { $in: flagged.map((listing) => listing._id) },
      status: { $in: ["awaiting_transfer", "transfer_sent", "delivered", "claim_open", "payout_due"] },
    })
      .select("listingId")
      .lean()
    for (const order of held) {
      const key = order.listingId.toString()
      heldByFlag.set(key, (heldByFlag.get(key) ?? 0) + 1)
    }
  }

  const userIds = [
    ...listings.map((listing) => listing.sellerId),
    ...flagged.map((listing) => listing.sellerId),
    ...orders.flatMap((order) => [order.sellerId, order.buyerId]),
  ]
  const users = await User.find({ _id: { $in: userIds } }).select("name email").lean()
  const userById = new Map(users.map((user) => [user._id.toString(), user]))
  const listingById = new Map(listings.map((listing) => [listing._id.toString(), listing]))

  // Orders whose listing is older than the 200 shown.
  const missingListingIds = orders
    .map((order) => order.listingId.toString())
    .filter((id) => !listingById.has(id))
  if (missingListingIds.length > 0) {
    const more = await ExternalResaleListing.find({ _id: { $in: missingListingIds } }).lean()
    for (const listing of more) listingById.set(listing._id.toString(), listing)
  }

  const person = (id: { toString(): string } | null | undefined) => {
    const user = id ? userById.get(id.toString()) : undefined
    return user ? { name: user.name || user.email, email: user.email } : { name: "—", email: "" }
  }
  const money = (amount: number, currency: string) =>
    format.number(toMajorUnits(amount, currency), { style: "currency", currency, currencyDisplay: "code" })
  // Event times in the event's own time zone, the rest in one for the team.
  const when = (value: Date | null | undefined, timeZone = OTHER_APP_TIME_ZONE) =>
    value ? format.dateTime(value, { ...STAFF_DATE, timeZone }) : "—"

  function statusLabel(status: string) {
    if (status === "pending_review" || status === "rejected") return review(status)
    return t.has(`status.${status}`) ? t(`status.${status}`) : status
  }

  // Transfer proof the claims queue still has to check.
  const proofPending = (order: (typeof orders)[number]) =>
    ["transfer_sent", "delivered"].includes(order.status) &&
    order.transferReviewRequired && order.transferReviewStatus === "pending" &&
    order.sellerEvidenceAt && !order.refundStartedAt && !order.refundedAt &&
    !order.stripeDisputeBlocked && (!order.claim || order.claim.state === "resolved_seller")

  // What needs a person now, queues with work first. The numbers come from the
  // rows below, so there is none when a filter or the 200-row limit hides some.
  const tasks: { href: string; label: string; count?: number }[] = [
    {
      href: "/dashboard/admin/resale-verification",
      label: ui("reviewListings"),
      count: listingsFilter || listings.length === 200 ? undefined
        : listings.filter((listing) => listing.status === "pending_review" && listing.verification?.status === "pending").length,
    },
    {
      href: "/dashboard/admin/resale-claims",
      label: ui("reviewClaims"),
      count: salesFilter || orderId || orders.length === 200 ? undefined
        : orders.filter((order) => proofPending(order) || (order.status === "claim_open" && order.claim?.state === "needs_review")).length,
    },
    ...(flagged.length > 0 ? [{ href: "#dates", label: ui("checkDates"), count: flagged.length }] : []),
    { href: "/dashboard/support", label: ui("answerSupport") },
  ]
  tasks.sort((a, b) => Number(Boolean(b.count)) - Number(Boolean(a.count)))

  const evidenceLink = "inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-lime underline"
  const allOption = { value: "", label: board("all") }
  const statusOption = (value: string) => ({ value, label: statusLabel(value) })

  return (
    <Page width="wide">
      <PageHeader title={t("title")} />

      <nav aria-label={ui("needsYou")} className="grid gap-3 sm:grid-cols-2 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
        {tasks.map(({ href, label, count }, index) => (
          <Link key={href} href={href} prefetch={false} className={`${index === 0 ? "tt-primary" : "tt-secondary"} !justify-between`}>
            {label}
            {count !== undefined && <span className="tt-mono tabular-nums">{count}</span>}
          </Link>
        ))}
      </nav>

      {flagged.length > 0 && (
        <section id="dates" className="tt-card mt-8 scroll-mt-24 !border-warning/50 p-4 sm:p-6">
          <SectionTitle>{t("dateCheck.title", { count: flagged.length })}</SectionTitle>
          <p className="max-w-3xl text-sm leading-6 text-muted">{t("dateCheck.description")}</p>
          <ul className="mt-2 divide-y divide-line">
            {flagged.map((listing) => {
              const seller = person(listing.sellerId)
              const reference = listing.dateCheck?.referenceStartsAt ?? null
              const source = listing.dateCheck?.referenceSource

              return (
                <li
                  key={listing._id.toString()}
                  className="grid gap-4 py-4 [overflow-wrap:anywhere] text-sm text-white/90 md:grid-cols-[2fr_2fr_auto]"
                >
                  <div>
                    <p className="font-bold text-white">{listing.event.name}</p>
                    <p className="text-xs text-white/70">
                      {listing.event.venueName}, {listing.event.city} · {listing.ticketLabel}
                    </p>
                    <p className="mt-1 text-xs text-white/70">
                      {seller.name} · {seller.email}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p>
                      <span className="text-white/70">{t("dateCheck.sellerTime")}</span>{" "}
                      <span className="font-semibold">{when(listing.event.startsAt, listingTimeZone(listing.event))}</span>
                    </p>
                    <p>
                      <span className="text-white/70">
                        {source ? t(`dateCheck.source.${source}`) : t("dateCheck.source.unknown")}
                      </span>{" "}
                      <span className="font-semibold text-warning">{when(reference, listingTimeZone(listing.event))}</span>
                    </p>
                    <p className="text-xs text-white/70">
                      {t("dateCheck.held", { count: heldByFlag.get(listing._id.toString()) ?? 0 })}
                    </p>
                  </div>
                  <ExternalDateCheckActions
                    listingId={listing._id.toString()}
                    referenceLabel={reference ? when(reference, listingTimeZone(listing.event)) : null}
                  />
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {listed + heldCount + toPay + problems > 0 && (
        <Stats className="mt-8" items={[
          { label: t("counts.problems"), value: problems, tone: problems > 0 ? "danger" : undefined, href: queueHref("sales", "claim_open") },
          { label: t("counts.held"), value: heldCount, tone: heldCount > 0 ? "warning" : undefined, href: queueHref("sales", "held") },
          { label: t("counts.toPay"), value: toPay, href: queueHref("sales", "payout_due") },
          { label: t("counts.listed"), value: listed, href: queueHref("listings", "active") },
        ]} />
      )}

      <section id="sales" className="mt-12 scroll-mt-24">
        <SectionTitle>{t("sales.title")} <span className="tt-mono text-xl text-muted">{orders.length}{orders.length === 200 ? "+" : ""}</span></SectionTitle>
        <QueueFilters
          label={t("sales.title")}
          options={[allOption, { value: "held", label: t("counts.held") }, ...salesStatuses.map(statusOption)]}
          active={salesFilter ?? ""}
          hrefFor={value => queueHref("sales", value)}
        />
        {orderId && (
          <p className="mt-4 flex flex-wrap items-center gap-3 text-sm">
            <span className="tt-mono text-muted">{orderId}</span>
            <Link className="inline-flex min-h-11 items-center font-semibold text-lime underline" href={queueHref("sales", "")}>{ui("showAll")}</Link>
          </p>
        )}
        {orders.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title={salesFilter ? ui("emptyFiltered") : t("sales.empty")}
              description={salesFilter ? undefined : ui("emptySales")}
              action={salesFilter && <Link className="tt-secondary" href={queueHref("sales", "")}>{ui("showAll")}</Link>}
            />
          </div>
        ) : (
          <div role="region" aria-label={t("sales.title")} tabIndex={0} className="mt-4 overflow-x-auto border-y border-line [&_tbody_tr:hover]:bg-surface [&_td]:max-w-sm [&_td]:[overflow-wrap:anywhere] [&_thead]:bg-surface">
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead className="border-b border-line text-xs text-muted">
                <tr>
                  <th className="px-4 py-3">{t("columns.event")}</th>
                  <th className="px-4 py-3">{t("columns.status")}</th>
                  <th className="px-4 py-3">{t("columns.seller")}</th>
                  <th className="px-4 py-3">{t("columns.buyer")}</th>
                  <th className="px-4 py-3 text-right">{t("columns.buyerPaid")}</th>
                  <th className="px-4 py-3 text-right">{t("columns.sellerGets")}</th>
                  <th className="px-4 py-3">{t("columns.payoutFrom")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {orders.map((order) => {
                  const listing = listingById.get(order.listingId.toString())
                  const seller = person(order.sellerId)
                  const buyer = person(order.buyerId)
                  return (
                    <tr key={order._id.toString()} className="align-top text-white/90">
                      <td className="px-4 py-3">
                        <p className="font-bold text-white">{listing?.event.name ?? "—"}</p>
                        <p className="tt-mono mb-1 text-xs text-muted">{order._id.toString()}</p>
                        <p className="text-xs text-white/70">
                          {when(order.eventStartsAt, listingTimeZone(listing?.event))} · {listing?.ticketLabel}
                        </p>
                        <p className="text-xs text-white/70">
                          {otherAppPlatformName(listing?.platform, listing?.platformName)} ·{" "}
                          {t(`delivery.${order.deliveryMethod}`)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusPill status={order.status} label={statusLabel(order.status)} />
                        {(order.status === "claim_open" || proofPending(order)) && (
                          <Link href={`/dashboard/admin/resale-claims?order=${order._id}`} prefetch={false} className="flex min-h-11 items-center text-sm font-semibold text-lime underline">
                            {queue("review")}
                          </Link>
                        )}
                        {order.status === "payout_due" &&
                          (order.payoutError || !resaleAutoPayoutsEnabled()) && (
                          <p className="mt-1 max-w-56 text-xs font-bold text-danger">
                            {order.payoutError ? ui("payoutFailed", { reason: order.payoutError.replaceAll("_", " ") }) : ui("payoutsOff")}
                          </p>
                        )}
                        {order.transferReviewRequired && <Expandable
                          className="mt-1"
                          summaryClassName="!py-1.5 text-xs font-semibold text-white/85"
                          summary={ui("proofNotices")}
                        >
                          <div className="pb-1 text-xs leading-5 text-white/75">
                            {ui("proofReview", { status: ui(`proofStatus.${order.transferReviewStatus ?? "none"}`) })}<br />
                            {ui("sellerNotified", { done: order.sellerPaidNoticeAt ? "yes" : "no" })}<br />
                            {ui("buyerNotified", { status: order.buyerApprovedNoticeDeliveredAt ? "delivered" : order.buyerNoticeWaivedAt ? "waived" : order.buyerApprovedNoticeDeliveryStatus ?? "pending" })}
                          </div>
                        </Expandable>}
                        {order.stripeDisputeStatus && <p className="mt-1 text-xs font-bold text-danger">{ui("dispute", { status: order.stripeDisputeStatus })}</p>}
                        {order.stripeRefundStatus && order.stripeRefundStatus !== "succeeded" && <p className="mt-1 text-xs font-bold text-danger">{ui("refund", { status: order.stripeRefundStatus })}</p>}
                        {order.eventEndsAt && (
                          <div className="mt-1 flex flex-wrap gap-x-4">
                            {order.sellerEvidenceAt && <EvidenceLink className={evidenceLink} href={`/api/admin/external-resale-orders/${order._id}/evidence/seller`}>{ui("sellerProof")}</EvidenceLink>}
                            {order.buyerEvidenceAt && <EvidenceLink className={evidenceLink} href={`/api/admin/external-resale-orders/${order._id}/evidence/buyer`}>{ui("buyerProof")}</EvidenceLink>}
                          </div>
                        )}
                        {order.paidAt && (
                          <p className="mt-1 text-xs text-white/70">{t("paidOn", { date: when(order.paidAt) })}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{seller.name}</p>
                        <p className="text-xs text-white/70">{seller.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{buyer.name}</p>
                        <p className="text-xs text-white/70">{buyer.email}</p>
                      </td>
                      <td className="tt-mono whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">{money(order.buyerTotal, order.currency)}</td>
                      <td className="tt-mono whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-lime">
                        {money(order.sellerProceeds, order.currency)}
                      </td>
                      <td className="px-4 py-3 text-xs text-white/80">
                        {order.status === "paid_out" ? when(order.paidOutAt) : when(order.payoutEligibleAt)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section id="listings" className="mt-12 scroll-mt-24">
        <SectionTitle>{t("listings.title")} <span className="tt-mono text-xl text-muted">{listings.length}{listings.length === 200 ? "+" : ""}</span></SectionTitle>
        <QueueFilters
          label={t("listings.title")}
          options={[allOption, ...EXTERNAL_LISTING_STATUSES.map(statusOption)]}
          active={listingsFilter ?? ""}
          hrefFor={value => queueHref("listings", value)}
        />
        {listings.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title={listingsFilter ? ui("emptyFiltered") : t("listings.empty")}
              description={listingsFilter ? undefined : ui("emptyListings")}
              action={listingsFilter && <Link className="tt-secondary" href={queueHref("listings", "")}>{ui("showAll")}</Link>}
            />
          </div>
        ) : (
          <div role="region" aria-label={t("listings.title")} tabIndex={0} className="mt-4 overflow-x-auto border-y border-line [&_tbody_tr:hover]:bg-surface [&_td]:max-w-sm [&_td]:[overflow-wrap:anywhere] [&_thead]:bg-surface">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="border-b border-line text-xs text-muted">
                <tr>
                  <th className="px-4 py-3">{t("columns.event")}</th>
                  <th className="px-4 py-3">{t("columns.status")}</th>
                  <th className="px-4 py-3">{t("columns.seller")}</th>
                  <th className="px-4 py-3 text-right">{t("columns.price")}</th>
                  <th className="px-4 py-3">{t("columns.listedOn")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {listings.map((listing) => {
                  const seller = person(listing.sellerId)

                  return (
                    <tr key={listing._id.toString()} className="align-top text-white/90">
                      <td className="px-4 py-3">
                        <p className="font-bold text-white">{listing.event.name}</p>
                        <p className="text-xs text-white/70">
                          {when(listing.event.startsAt, listingTimeZone(listing.event))} · {listing.event.venueName}, {listing.event.city}
                        </p>
                        <p className="text-xs text-white/70">
                          {otherAppPlatformName(listing.platform, listing.platformName)} · {listing.ticketLabel} ·{" "}
                          {t(`delivery.${listing.deliveryMethod}`)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusPill status={listing.status} label={statusLabel(listing.status)} />
                        {listing.removal && (
                          <p className="mt-1 max-w-56 text-xs text-white/70">{listing.removal.reason}</p>
                        )}
                        {["active", "reserved"].includes(listing.status) && (
                          <ExternalResaleUnpublishAction listingId={listing._id.toString()} />
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{seller.name}</p>
                        <p className="text-xs text-white/70">{seller.email}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <p className="tt-mono font-semibold tabular-nums">{money(listing.listingPrice, listing.currency)}</p>
                        <p className="text-xs text-white/70">
                          {t("paidPrice", { amount: money(listing.acquisitionPrice, listing.currency) })}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-white/80">{when(listing.createdAt)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </Page>
  )
}
