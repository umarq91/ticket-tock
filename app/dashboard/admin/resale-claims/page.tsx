// Admin: claims on tickets from other platforms that the automatic rules
// could not decide (both sides have given their account), and sales whose
// buyer never confirmed receiving the transfer (opened automatically 24
// hours after the event start; the buyer can still confirm or report while
// it waits here). Each shows a short summary and a suggested outcome; only
// the buttons move money.

import Link from "next/link"
import { BadgeCheck } from "lucide-react"
import { getFormatter, getTranslations } from "next-intl/server"
import { ShowMore } from "@/components/motion"
import { EvidenceLink, Facts, QueueItem, QueueTitle, STAFF_DATE } from "@/components/admin/Queue"
import { QueueFilters } from "@/components/admin/QueueFilters"
import { DetailsGroup, DetailsRow, EmptyState, Page, PageHeader, SectionTitle } from "@/components/ui/Page"
import { listingTimeZone } from "@/lib/commerce/resaleMarkets"
import { ExternalTransferReviewActions } from "@/components/admin/ExternalTransferReviewActions"
import {
  redirect,
} from "next/navigation"

import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
  summarizeExternalClaim,
} from "@/lib/commerce/externalResaleClaimSummary"
import {
  dbConnect,
} from "@/lib/dbConnect"
import { OTHER_APP_TIME_ZONE } from "@/lib/commerce/otherAppPlatforms"
import { toMajorUnits } from "@/lib/pricing/currencyUnits"
import ExternalResaleListing from "@/models/ExternalResaleListing"
import ExternalResaleOrder from "@/models/ExternalResaleOrder"

import {
  ClaimDecisionButtons,
} from "./ClaimDecisionButtons"

export const dynamic =
  "force-dynamic"

const queues = ["", "proof", "needs_review", "awaiting_seller"] as const

export default async function ResaleClaimsPage({ searchParams }: {
  searchParams: Promise<{ queue?: string; order?: string }>
}) {
  const user =
    await requireCurrentUser()

  if (user.role !== "admin") {
    redirect("/unauthorised")
  }

  const [ui, common, back, format] = await Promise.all([
    getTranslations("UiDashboard.claims"), getTranslations("UiAdmin.queue"), getTranslations("DashboardBack"), getFormatter(),
  ])
  const params = await searchParams
  const queue = queues.find(value => value === params.queue) ?? ""
  const orderId = typeof params.order === "string" && /^[0-9a-f]{24}$/i.test(params.order) ? params.order : null
  const orderFilter = orderId ? { _id: orderId } : {}
  const showProof = !queue || queue === "proof"

  await dbConnect()

  const orders = queue === "proof" ? [] :
    await ExternalResaleOrder.find({
      ...orderFilter,
      ...(queue ? { "claim.state": queue } : {}),
      status:
        "claim_open",
    })
      .sort({
        "claim.openedAt": 1,
      })
      .limit(50)

  const transferReviews = !showProof ? [] : await ExternalResaleOrder.find({
    ...orderFilter,
    transferReviewRequired: true,
    transferReviewStatus: "pending",
    status: { $in: ["transfer_sent", "delivered"] },
    sellerEvidenceAt: { $ne: null },
    refundStartedAt: null, refundedAt: null, stripeDisputeBlocked: { $ne: true },
    $or: [{ claim: null }, { "claim.state": "resolved_seller" }],
  }).sort({ sellerEvidenceAt: 1 }).limit(100).lean()

  // Summaries are written once, when a claim first needs a decision.
  for (const order of orders) {
    if (
      order.claim?.state ===
      "needs_review" &&
      !order.claim.aiSummary
    ) {
      const result =
        await summarizeExternalClaim(
          order,
        )

      order.claim.aiSummary =
        result.summary
      order.claim.aiRecommendation =
        result.recommendation

      // Only the summary is written, and only if the claim is unchanged:
      // a decision or refund at the same moment is never overwritten.
      await ExternalResaleOrder.updateOne(
        {
          _id:
            order._id,
          status:
            "claim_open",
          "claim.openedAt":
            order.claim.openedAt,
          "claim.description":
            order.claim.description,
          "claim.aiSummary":
            null,
        },
        {
          $set: {
            "claim.aiSummary":
              result.summary,
            "claim.aiRecommendation":
              result.recommendation,
          },
        },
      )
    }
  }

  const listings =
    await ExternalResaleListing.find({
      _id: {
        $in:
          [...orders, ...transferReviews].map(order => order.listingId),
      },
    })
      .select("platform platformName event ticketLabel")
      .lean()

  const listingById =
    new Map(
      listings.map(listing => [
        listing._id.toString(),
        listing,
      ]),
    )

  const toDecide =
    orders.filter(order =>
      order.claim?.state ===
      "needs_review",
    )

  const waiting =
    orders.filter(order =>
      order.claim?.state ===
      "awaiting_seller",
    )

  const waitingForStaff = transferReviews.length + toDecide.length
  const nothing = waitingForStaff + waiting.length === 0
  const money = (amount: number, currency: string) =>
    format.number(toMajorUnits(amount, currency), { style: "currency", currency, currencyDisplay: "code" })
  // Event times in the event's own time zone, the rest in one for the team.
  const when = (value: Date, timeZone = OTHER_APP_TIME_ZONE) => format.dateTime(value, { ...STAFF_DATE, timeZone })
  const evidence = (order: { _id: { toString(): string } }, side: "seller" | "buyer") =>
    `/api/admin/external-resale-orders/${order._id}/evidence/${side}`

  return (
    <Page>
      <PageHeader
        back={{ href: "/dashboard", label: back("label") }}
        title={<QueueTitle count={waitingForStaff} more={transferReviews.length === 100 || orders.length === 50}>{ui("title")}</QueueTitle>}
      />
      <QueueFilters
        label={ui("filterLabel")}
        options={queues.map(value => ({ value, label: ui(`queues.${value || "all"}`) }))}
        active={queue}
        hrefFor={value => {
          const next = new URLSearchParams()
          if (value) next.set("queue", value)
          if (orderId) next.set("order", orderId)
          return `/dashboard/admin/resale-claims${next.size ? "?" + next : ""}`
        }}
        counts={queue === "" ? { proof: transferReviews.length, needs_review: toDecide.length, awaiting_seller: waiting.length } : undefined}
      />
      {orderId && (
        <p className="mt-4 flex flex-wrap items-center gap-x-3 text-sm">
          <span>{ui("order")} <span className="tt-mono [overflow-wrap:anywhere]">{orderId}</span></span>
          <Link prefetch={false} href="/dashboard/admin/resale-claims" className="inline-flex min-h-11 items-center font-semibold text-lime underline">{ui("clearOrder")}</Link>
        </p>
      )}

      <div className="mt-8 space-y-12">
        {nothing && (
          <EmptyState icon={BadgeCheck} title={common("nothingWaiting")}
            description={ui(queue === "proof" ? "emptyProof" : queue === "awaiting_seller" ? "emptyWaiting" : "emptyDecide")} />
        )}

        {transferReviews.length > 0 && (
          <section>
            <SectionTitle>{ui("queues.proof")}</SectionTitle>
            <p className="-mt-2 mb-4 text-sm leading-6 text-muted">{ui("proofRule")}</p>
            <div className="space-y-4">
              {transferReviews.map(order => {
                const listing = listingById.get(order.listingId.toString())
                const startsAt = <time dateTime={order.eventStartsAt.toISOString()}>{when(order.eventStartsAt, listingTimeZone(listing?.event))}</time>
                return (
                  <QueueItem
                    key={order._id.toString()}
                    defaultOpen={waitingForStaff === 1}
                    chips={<span className="tt-chip" data-tone="warning"><span aria-hidden className="tt-dot" />{ui("proofChip")}</span>}
                    title={listing?.event.name ?? ui("unknownEvent")}
                    details={<><span className="text-lime">{startsAt}</span><br />{listing?.ticketLabel} · {listing?.event.venueName}</>}
                  >
                    <div className="flex flex-wrap gap-3">
                      <EvidenceLink href={evidence(order, "seller")}>{ui("sellerProof")}</EvidenceLink>
                      {order.buyerEvidenceAt && <EvidenceLink href={evidence(order, "buyer")}>{ui("buyerProof")}</EvidenceLink>}
                    </div>
                    <Facts items={[
                      { label: ui("transferEmail"), value: order.transferRecipientEmail },
                      { label: ui("eventDate"), value: startsAt },
                      { label: ui("seat"), value: listing?.ticketLabel },
                      { label: ui("quantity"), value: "1" },
                      { label: ui("order"), value: <span className="tt-mono">{order._id.toString()}</span> },
                      order.sellerEvidenceAt && { label: ui("proofSent"), value: <time dateTime={order.sellerEvidenceAt.toISOString()}>{when(order.sellerEvidenceAt)}</time> },
                    ]} />
                    {order.sellerEvidenceAt && <ExternalTransferReviewActions orderId={order._id.toString()} evidenceAt={order.sellerEvidenceAt.toISOString()} />}
                  </QueueItem>
                )
              })}
            </div>
          </section>
        )}

        {toDecide.length > 0 && (
          <section>
            <SectionTitle>{ui("queues.needs_review")}</SectionTitle>
            <div className="space-y-4">
              {toDecide.map(order => {
                const listing = listingById.get(order.listingId.toString())
                const claim = order.claim!
                return (
                  <QueueItem
                    key={order._id.toString()}
                    defaultOpen={waitingForStaff === 1}
                    chips={
                      <span className="tt-chip" data-tone={claim.openedBy === "rules" ? "warning" : "danger"}>
                        <span aria-hidden className="tt-dot" />
                        {ui(claim.openedBy === "rules"
                          ? (order.transferReviewRequired ? "autoProof" : "autoUnconfirmed")
                          : `reasons.${claim.reason}`)}
                      </span>
                    }
                    title={listing?.event.name ?? ui("unknownEvent")}
                    details={<>{listing?.ticketLabel} · {ui(order.deliveryMethod === "bearer_qr" ? "qrTicket" : "platformTransfer")}<br />{ui("openedOn", { date: when(claim.openedAt) })}</>}
                    amountLabel={ui("buyerPaid")}
                    amount={money(order.buyerTotal, order.currency)}
                  >
                    <dl className="grid gap-x-6 gap-y-4 text-sm leading-6 sm:grid-cols-2">
                      <div>
                        <dt className="font-bold text-white">{ui("buyerSays")}</dt>
                        <dd className="mt-1 text-white/85">{claim.description}</dd>
                      </div>
                      <div>
                        <dt className="font-bold text-white">{ui("sellerSays")}</dt>
                        <dd className="mt-1 text-white/85">{claim.sellerResponse ?? ui("noReply")}</dd>
                      </div>
                      <div className="border-t border-line pt-4 sm:col-span-2">
                        <dt className="font-bold text-white">{ui("summary")}</dt>
                        <dd className="mt-1 whitespace-pre-line text-white/85">{claim.aiSummary}</dd>
                        {claim.aiRecommendation && (
                          <dd className="mt-2 font-bold text-lime">
                            {ui(claim.aiRecommendation === "refund_buyer" ? "suggestRefund" : "suggestPay")}
                          </dd>
                        )}
                      </div>
                    </dl>
                    {order.eventEndsAt && (order.sellerEvidenceAt || order.buyerEvidenceAt) && (
                      <div className="flex flex-wrap gap-3">
                        {order.sellerEvidenceAt && <EvidenceLink href={evidence(order, "seller")}>{ui("sellerProof")}</EvidenceLink>}
                        {order.buyerEvidenceAt && <EvidenceLink href={evidence(order, "buyer")}>{ui("buyerProof")}</EvidenceLink>}
                      </div>
                    )}
                    {order.earlierClaims?.map(earlier => (
                      <p key={earlier.openedAt.toISOString()} className="border-l-2 border-line pl-3 text-sm leading-6 text-white/80">
                        {ui("earlier", { description: earlier.description })}{earlier.decisionNote ? ` ${ui("earlierNote", { note: earlier.decisionNote })}` : ""}
                      </p>
                    ))}
                    <p className="text-sm text-muted">{ui("order")} <span className="tt-mono">{order._id.toString()}</span></p>
                    {order.transferReviewRequired && (
                      <p className={`border-l-2 pl-3 text-sm leading-6 text-white/90 ${order.transferReviewStatus !== "approved" || !order.buyerApprovedNoticeDeliveredAt ? "border-warning" : "border-lime"}`}>
                        {ui(!order.sellerEvidenceAt
                          ? "proofState.missing"
                          : order.transferReviewStatus !== "approved"
                            ? "proofState.notApproved"
                            : order.buyerApprovedNoticeDeliveredAt
                              ? "proofState.notified"
                              : "proofState.notNotified")}
                      </p>
                    )}
                    <ClaimDecisionButtons orderId={order._id.toString()} />
                  </QueueItem>
                )
              })}
            </div>
          </section>
        )}

        {waiting.length > 0 && (
          <section>
            <SectionTitle>{ui("queues.awaiting_seller")}</SectionTitle>
            <p className="-mt-2 text-sm leading-6 text-muted">{ui("waitingRule")}</p>
            <ShowMore as="ul" limit={8} className="mt-2 divide-y divide-line">
              {waiting.map(order => (
                <li key={order._id.toString()} className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm [overflow-wrap:anywhere]">
                  <span className="min-w-0">
                    <span className="block font-semibold text-white">{listingById.get(order.listingId.toString())?.event.name ?? ui("unknownEvent")}</span>
                    <span className="text-muted">{ui(`reasons.${order.claim!.reason}`)}</span>
                  </span>
                  <span className="tt-chip" data-tone="warning">
                    <span aria-hidden className="tt-dot" />
                    {ui("replyDue", { date: when(order.claim!.sellerResponseDeadlineAt) })}
                  </span>
                </li>
              ))}
            </ShowMore>
          </section>
        )}

        <DetailsGroup>
          <DetailsRow title={ui("howTitle")}>
            <ul className="space-y-2">
              <li>{ui("howProof")}</li>
              <li>{ui("howDecide")}</li>
              <li>{ui("howWaiting")}</li>
            </ul>
          </DetailsRow>
        </DetailsGroup>
      </div>
    </Page>
  )
}
