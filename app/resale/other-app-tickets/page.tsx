// app/resale/other-app-tickets/page.tsx
//
// TockTrade on the website: the signed-in person's tickets from other apps,
// bought or sold. Buyers see their QR code (or the transfer steps) and can
// report a problem; sellers see what to do next and when they're paid. Same
// data and rules as the app's "My tickets from other apps".

import type { QueryFilter } from "mongoose"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowUpRight, CheckCircle2, Clock, Inbox } from "lucide-react"
import { getFormatter, getLocale, getTranslations } from "next-intl/server"

import { auth } from "@/auth"
import { requireCurrentUser } from "@/lib/auth/requireCurrentUser"
import { EventPrint } from "@/components/resale/EventPrint"
import { Expandable, Handoff, SearchExpand, TabPill } from "@/components/motion"
import { orderHistoryCopy } from "@/components/resale/orderHistoryCopy"
import { sellerCopy } from "@/components/resale/sellerCopy"
import { OtherAppOrderActions } from "@/components/resale/OtherAppOrderActions"
import { BackLink, EmptyState, Page, PageHeader, SectionTitle } from "@/components/ui/Page"
import { buyerClaimReasons } from "@/lib/commerce/externalClaimWindows"
import { serializeExternalOrder } from "@/lib/commerce/externalResaleSerialize"
import { otherAppPlatformName } from "@/lib/commerce/otherAppPlatforms"
import { listingTimeZone } from "@/lib/commerce/resaleMarkets"
import { dbConnect } from "@/lib/dbConnect"
import { EXTERNAL_RESALE_ENABLED } from "@/lib/features"
import { toMajorUnits } from "@/lib/pricing/currencyUnits"
import ExternalResaleListing from "@/models/ExternalResaleListing"
import ExternalResaleOrder, { EXTERNAL_CLAIM_REASONS, type IExternalResaleOrder } from "@/models/ExternalResaleOrder"

export const dynamic = "force-dynamic"

const historyPath = "/resale/other-app-tickets"
const pageSize = 8
const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ResaleMvp")

  return { title: t("orders"), robots: { index: false, follow: false } }
}

type SerializedOrder = Awaited<ReturnType<typeof serializeExternalOrder>>

// Orders waiting for this person come first on the page, with their button open.
function isYourTurn(order: SerializedOrder) {
  if (order.role === "buyer") return order.canConfirmReceived && order.status !== "awaiting_transfer"
  return order.status === "awaiting_transfer" || order.canResubmitTransferProof ||
    (order.status === "claim_open" && order.claim?.state === "awaiting_seller")
}

function isFinished(order: SerializedOrder) {
  return ["paid_out", "refunded"].includes(order.status) || (order.role === "buyer" && order.status === "payout_due")
}

// The moment this person has to act by, if there is one.
function actionDeadline(order: SerializedOrder) {
  if (order.role !== "seller") return null
  if (order.status === "awaiting_transfer") return order.transferDeadlineAt
  return order.status === "claim_open" && order.claim?.state === "awaiting_seller"
    ? order.claim.sellerResponseDeadlineAt : null
}

// Reflect the same transfer review state as the status label.
function statusTone(order: SerializedOrder): "lime" | "warning" | "danger" | undefined {
  const { role, status } = order
  if (status === "claim_open" || order.canResubmitTransferProof) return "danger"
  if (status === "refunded") return undefined
  if (order.transferReviewRequired && ["transfer_sent", "delivered"].includes(status)) {
    return order.transferReviewStatus === "approved" ? "lime" : "warning"
  }
  if (isYourTurn(order)) return "warning"
  if (status === "delivered" || (role === "seller" && isPaidStatus(status))) return "lime"
  return undefined
}

const isPaidStatus = (status: string) => status === "payout_due" || status === "paid_out"

// Steps of one order, read only from its status and timestamps.
function orderTimeline(order: SerializedOrder, paidAt: string | null) {
  const { status } = order
  const past = (...values: string[]) => values.includes(status)
  const delivered = past("delivered", "payout_due", "paid_out")
  const steps: { key: string, done: boolean, at: string | null, tone?: "danger", prefix?: "dueBy" | "expected" }[] = [
    { key: "paid", done: true, at: paidAt },
  ]
  if (order.deliveryMethod === "platform_transfer") {
    steps.push(
      status === "awaiting_transfer"
        ? { key: "transferSent", done: false, at: order.transferDeadlineAt, prefix: "dueBy" }
        : { key: "transferSent", done: Boolean(order.transferSentAt) || delivered, at: order.transferSentAt },
      { key: order.role === "buyer" ? "received" : "buyerReceived", done: Boolean(order.buyerConfirmedAt) || delivered, at: order.buyerConfirmedAt },
    )
  } else {
    steps.push({ key: "qrReady", done: status !== "awaiting_transfer", at: null })
  }
  if (status === "claim_open") steps.push({ key: "claim", done: false, at: null, tone: "danger" })
  if (status === "refunded") {
    steps.push({ key: "refunded", done: true, at: null, tone: "danger" })
  } else {
    const finished = status === "paid_out" || (order.role === "buyer" && past("payout_due", "paid_out"))
    steps.push({ key: order.role === "seller" ? "payout" : "complete", done: finished, at: finished ? null : order.payoutEligibleAt, prefix: "expected" })
  }
  return steps
}

export default async function OtherAppTicketsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  if (!EXTERNAL_RESALE_ENABLED) {
    notFound()
  }

  const [session, t, tRoot, format, params, locale, mvp, ui] = await Promise.all([
    auth(),
    getTranslations("OtherAppResale.orders"),
    getTranslations("OtherAppResale"),
    getFormatter(),
    searchParams,
    getLocale(),
    getTranslations("ResaleMvp"),
    getTranslations("UiSelling"),
  ])

  const userId = session?.user?.id ?? null

  // A notification or checkout link focuses just that paid order, regardless
  // of how far back it sits in the user's history. Never relax owner checks.
  const focused = typeof params.order === "string" && /^[a-f0-9]{24}$/i.test(params.order)
    ? params.order.toLowerCase() : ""
  const role = !focused && (params.role === "buyer" || params.role === "seller") ? params.role : "all"
  const status = !focused && (params.status === "active" || params.status === "claims" || params.status === "closed")
    ? params.status : "any"
  const q = !focused && typeof params.q === "string" ? params.q.trim().slice(0, 100) : ""
  const filtered = Boolean(q) || status !== "any"
  const requested = typeof params.page === "string" && /^\d{1,7}$/.test(params.page) ? Number(params.page) : 1
  const copy = orderHistoryCopy(locale)
  function historyUrl(nextRole: string, page = 1) {
    const query = new URLSearchParams()
    if (nextRole !== "all") query.set("role", nextRole)
    if (status !== "any") query.set("status", status)
    if (q) query.set("q", q)
    if (page > 1) query.set("page", String(page))
    return query.size ? `${historyPath}?${query}` : historyPath
  }

  if (!userId) {
    const callback = focused
      ? `${historyPath}?order=${focused}${params.checkout === "success" ? "&checkout=success" : ""}`
      : historyUrl(role, requested)
    return (
      <Page>
        <PageHeader
          title={mvp("orders")}
          description={tRoot("signInToSee")}
          action={
            <Link href={`/signin?callbackUrl=${encodeURIComponent(callback)}`} className="tt-primary">{tRoot("signIn")}</Link>
          }
        />
      </Page>
    )
  }

  await requireCurrentUser()
  await dbConnect()

  const scope: QueryFilter<IExternalResaleOrder> = {
    ...(role === "buyer" ? { buyerId: userId } : role === "seller" ? { sellerId: userId }
      : { $or: [{ buyerId: userId }, { sellerId: userId }] }),
    paidAt: { $ne: null },
    ...(focused && { _id: focused }),
  }
  if (status === "claims") scope.status = "claim_open"
  if (status === "active") scope.status = { $in: ["awaiting_transfer", "transfer_sent", "delivered", "payout_due", "payout_processing"] }
  if (status === "closed") scope.status = { $in: ["paid_out", "refunded"] }

  // Search only this viewer's listing metadata. Keep evidence, recipient
  // addresses and QR payloads out of the search and pagination queries.
  const matches = q ? await ExternalResaleListing.find({
    _id: { $in: await ExternalResaleOrder.distinct("listingId", scope) },
  }).select("event.name event.venueName event.city").lean() : []
  const term = normalize(q)
  const query: QueryFilter<IExternalResaleOrder> = q ? {
    ...scope,
    listingId: { $in: matches.filter(({ event }) =>
      normalize([event.name, event.venueName, event.city].join(" ")).includes(term),
    ).map(({ _id }) => _id) },
  } : scope

  const [total, claimCount] = await Promise.all([
    ExternalResaleOrder.countDocuments(query),
    // Across the whole history for this role tab, not just this page.
    ExternalResaleOrder.countDocuments({ ...scope, status: "claim_open" }),
  ])
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const page = Math.max(1, Math.min(pages, requested))
  const orders = await ExternalResaleOrder.find(query)
    .sort({ paidAt: -1, _id: -1 })
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .lean()

  // This is the signed-in home, so the first page also brings up older orders
  // that wait for this person. isYourTurn below has the final say.
  const older = !focused && !filtered && page === 1 && pages > 1
    ? await ExternalResaleOrder.find({
      $and: [scope, { _id: { $nin: orders.map(({ _id }) => _id) } }, { $or: [
        { sellerId: userId, status: "awaiting_transfer" },
        { sellerId: userId, status: "claim_open", "claim.state": "awaiting_seller" },
        { sellerId: userId, status: { $in: ["transfer_sent", "delivered"] }, transferReviewStatus: { $in: ["rejected", "sent_only"] } },
        { buyerId: userId, status: "transfer_sent" },
        { buyerId: userId, status: "claim_open", "claim.openedBy": "rules", "claim.state": "needs_review" },
      ] }],
    }).sort({ paidAt: -1, _id: -1 }).limit(20).lean()
    : []

  const listings = await ExternalResaleListing.find({
    _id: { $in: [...orders, ...older].map((order) => order.listingId) },
  })
    .select("+qrPayload platform platformName event ticketLabel")
    .lean()

  const listingById = new Map(listings.map((listing) => [listing._id.toString(), listing]))
  const now = new Date()

  const items = await Promise.all(
    [...orders, ...older].map(async (order) => {
      const listing = listingById.get(order.listingId.toString()) ?? null
      const isBuyer = order.buyerId.toString() === userId
      const data = await serializeExternalOrder({
        order,
        listing,
        viewerId: userId,
        // The QR is only ever shown to the buyer of a paid order.
        includeQr: isBuyer,
        qrPayload: isBuyer ? (listing?.qrPayload ?? null) : null,
      })

      return {
        data,
        claimReasons: isBuyer ? buyerClaimReasons(order, EXTERNAL_CLAIM_REASONS, now) : [],
        paidAt: order.paidAt?.toISOString() ?? null,
        // The viewer's own side of the price, for the details panel.
        breakdown: {
          listingPrice: order.listingPrice,
          fee: isBuyer ? order.buyerFee : order.sellerFee,
        },
      }
    }),
  )

  // Nearest deadline first; the rest keep their order, finished ones last.
  const todo = items.filter(({ data }) => isYourTurn(data))
    .sort((a, b) => (Date.parse(actionDeadline(a.data) ?? "") || Infinity) - (Date.parse(actionDeadline(b.data) ?? "") || Infinity) || 0)
  const onThisPage = new Set(orders.map(({ _id }) => _id.toString()))
  const rest = items.filter(({ data }) => !isYourTurn(data) && onThisPage.has(data.id))
    .sort((a, b) => Number(isFinished(a.data)) - Number(isFinished(b.data)))

  const justPaid = params.checkout === "success"
  const justPaidFound = justPaid && items.some(({ data }) => data.role === "buyer" && data.id === focused)

  const money = (amount: number, currency: string) =>
    format.number(toMajorUnits(amount, currency), { style: "currency", currency, currencyDisplay: "code" })

  function OrderRow({ item }: { item: (typeof items)[number] }) {
    const order = item.data
    const timeZone = listingTimeZone(order.event)
    const when = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeStyle: "short", timeZone })
    const role = order.role as "buyer" | "seller"
    const yourTurn = isYourTurn(order)
    const tone = statusTone(order)
    const platform = otherAppPlatformName(order.platform, order.platformName) || t("nextStep.ticketApp")
    const deadline = actionDeadline(order)
    const urgent = deadline !== null && Date.parse(deadline) - now.getTime() < 3 * 60 * 60 * 1000
    // An automatic review (the buyer never confirmed) has its own wording.
    const autoReview = !order.transferReviewRequired && order.claim?.openedBy === "rules" && order.claim.state === "needs_review"
    const claimStateKey = order.claim
      ? `claimState.${role}.${order.claim.state}${autoReview ? "_auto" : ""}`
      : null
    const statusLabel = order.transferReviewRequired && ["transfer_sent", "delivered"].includes(order.status)
      ? mvp(order.transferReviewStatus === "approved" ? "transferApprovedStatus" : "transferReviewStatus")
      : t(`status.${role}.${order.status}`)
    const steps = orderTimeline(order, item.paidAt)
    const current = steps.findIndex(step => !step.done)

    // Where the order stands. Always visible, also while the row is closed.
    const notes: string[] = []
    if (role === "buyer" && order.status === "awaiting_transfer" && order.transferDeadlineAt) {
      notes.push(ui("orders.waitingSeller", { deadline: when(order.transferDeadlineAt) }))
    }
    if (role === "buyer" && order.status === "transfer_sent") {
      notes.push(order.transferReviewRequired
        ? mvp(order.transferReviewStatus === "approved" ? "buyerTransferApproved" : "buyerTransferReview")
        : t("buyer.sellerSaysSent", { platform }))
    }
    if (role === "seller" && (order.status === "delivered" || order.status === "transfer_sent")) {
      notes.push(order.transferReviewRequired && order.transferReviewStatus !== "approved"
        ? mvp("sellerTransferReview")
        : t(order.status === "transfer_sent" && !order.transferReviewRequired ? "seller.payoutAfterConfirm" : "seller.payoutOn", {
          amount: money(order.amount, order.currency),
          date: format.dateTime(new Date(order.payoutEligibleAt), { dateStyle: "medium", timeZone }),
        }))
    }
    if (claimStateKey && t.has(claimStateKey)) notes.push(t(claimStateKey))
    if (order.transferReviewRequired && order.transferReviewStatus === "approved" && !order.buyerNotifiedAt) {
      notes.push(mvp("buyerNoticePending"))
    }

    const chip = (
      <span className="tt-chip" data-tone={tone}>
        <span aria-hidden className="tt-dot" data-live={yourTurn || undefined} />
        {statusLabel}
      </span>
    )
    const amount = (
      <span className="block">
        <span className="block text-xs font-semibold text-muted">{ui(role === "buyer" ? "orders.youPaid" : "orders.youReceive")}</span>
        <span className="tt-stat-value block text-xl text-white">{money(order.amount, order.currency)}</span>
      </span>
    )
    const event = (
      <span className="flex min-w-0 flex-1 items-start gap-4">
        {order.event && <EventPrint title={order.event.name} startsAt={order.event.startsAt} className="size-12 shrink-0 rounded-md sm:size-14" />}
        <span className="min-w-0">
          {order.event && <>
            <span id={`order-name-${order.id}`} className={`tt-display block leading-tight text-white ${yourTurn ? "text-2xl sm:text-3xl" : "text-xl sm:text-2xl"}`}>{order.event.name}</span>
            <span className="mt-1 block text-sm text-muted">
              <time className="tt-mono uppercase text-lime" dateTime={order.event.startsAt}>{when(order.event.startsAt)}</time>
              {" · "}{[order.event.venueName, order.event.city].filter(Boolean).join(", ")}
            </span>
          </>}
          <span className="mt-0.5 block text-sm text-white/85">
            {t(`role.${role}`)}{order.ticketLabel && ` · ${order.ticketLabel}`}
          </span>
        </span>
      </span>
    )

    const actions = (
      <>
        {role === "buyer" && order.qrSvg && (
          <div className="flex flex-col items-center gap-3 py-2">
            <div
              className="w-64 max-w-full rounded-md bg-white p-3 [&>svg]:size-full"
              // Markup made by the qrcode library from the ticket's code.
              dangerouslySetInnerHTML={{ __html: order.qrSvg }}
            />
            <p className="max-w-sm text-center text-sm text-white/85">{t("buyer.qrHint")}</p>
          </div>
        )}
        {role === "buyer" && order.status === "awaiting_transfer" && (
          <p className="text-sm leading-6 text-white/85">{ui("orders.waitingHint", { platform })}</p>
        )}
        {role === "seller" && order.status === "awaiting_transfer" && order.transferRecipientEmail && (
          <p className="text-sm leading-6 text-white/85">
            {ui("orders.sendTo", { platform })}
            <span className="tt-mono mt-1 block select-all text-lg font-bold text-lime">{order.transferRecipientEmail}</span>
          </p>
        )}
        {role === "seller" && order.canResubmitTransferProof && order.transferReviewNote && (
          <p className="border-l-2 border-danger pl-3 text-sm leading-6 text-white/90">{order.transferReviewNote}</p>
        )}
        {role === "seller" && order.status === "claim_open" && order.claim?.state === "awaiting_seller" && (
          <p className="border-l-2 border-danger pl-3 text-sm leading-6 text-white/90">
            <span className="font-bold text-white">{t(`claim.reasons.${order.claim.reason}`)}:</span> {order.claim.description}
          </p>
        )}
        <OtherAppOrderActions
          orderId={order.id}
          role={role}
          status={order.status}
          claimState={order.claim?.state ?? null}
          claimReasons={item.claimReasons}
          canConfirm={order.canConfirmReceived}
          requiresTransferEvidence={order.requiresTransferEvidence}
          canResubmitTransferProof={order.canResubmitTransferProof}
          transferReviewRequired={order.transferReviewRequired}
          platformLabel={platform}
        />
        {role === "buyer" && (
          <div className="text-xs leading-5 text-muted empty:hidden">
            {!item.claimReasons.includes("turned_away") && ["awaiting_transfer", "transfer_sent", "delivered"].includes(order.status) && (
              <p>{t("claim.doorOnly")}</p>
            )}
            {item.claimReasons.includes("wrong_event") && <p>{t("claim.wrongEventHint")}</p>}
          </div>
        )}
      </>
    )

    const details = (
      <div className="grid gap-x-10 gap-y-5 md:grid-cols-2">
        <ol aria-label={ui("orders.timeline")} className="relative ml-2 border-l border-line">
          {steps.map((step, index) => {
            const isCurrent = index === current
            return (
              <li key={step.key} className="relative pb-5 pl-6 last:pb-1" aria-current={isCurrent ? "step" : undefined}>
                <span
                  aria-hidden
                  className={`absolute -left-[7px] top-1 size-3.5 rounded-full border-2 ${
                    step.tone === "danger" ? "border-danger bg-danger"
                      : step.done ? "border-lime bg-lime"
                        : isCurrent ? "border-warning bg-background" : "border-line bg-background"
                  }`}
                />
                <p className={`text-sm font-semibold ${step.done || isCurrent ? "text-white" : "text-white/55"}`}>
                  {ui(`timeline.${step.key}`)}
                  <span className="sr-only"> ({ui(step.done ? "timeline.done" : isCurrent ? "timeline.current" : "timeline.upcoming")})</span>
                </p>
                {step.at && <p className="tt-mono mt-0.5 text-xs text-muted">{step.prefix ? `${ui(`timeline.${step.prefix}`)} ` : ""}{when(step.at)}</p>}
              </li>
            )
          })}
        </ol>
        <dl className="grid content-start gap-2 text-sm tabular-nums">
          <div className="flex justify-between gap-3 text-muted">
            <dt>{ui("orders.ticketPrice")}</dt>
            <dd>{money(item.breakdown.listingPrice, order.currency)}</dd>
          </div>
          <div className="flex justify-between gap-3 text-muted">
            <dt>{ui(role === "buyer" ? "orders.buyerFee" : "orders.sellerFee")}</dt>
            <dd>{role === "buyer" ? "+" : "−"}{money(item.breakdown.fee, order.currency)}</dd>
          </div>
          <div className="flex justify-between gap-3 border-t border-line pt-2 font-bold text-white">
            <dt>{ui(role === "buyer" ? "orders.youPaid" : "orders.youReceive")}</dt>
            <dd>{money(order.amount, order.currency)}</dd>
          </div>
          <div className="mt-1 flex justify-between gap-3 text-xs text-muted">
            <dt>{ui("orders.reference")}</dt>
            <dd className="tt-mono">{order.id.slice(-8).toUpperCase()} · {platform}</dd>
          </div>
        </dl>
      </div>
    )

    const article = {
      id: `order-${order.id}`,
      "aria-labelledby": order.event ? `order-name-${order.id}` : undefined,
      "aria-current": focused === order.id ? "true" as const : undefined,
    }

    if (!yourTurn) {
      const hasActions = role === "buyer" && (item.claimReasons.length > 0 || order.canConfirmReceived || Boolean(order.qrSvg) ||
        ["awaiting_transfer", "transfer_sent", "delivered"].includes(order.status))
      return (
        <article {...article} className="tt-card min-w-0 scroll-mt-28 px-4 [overflow-wrap:anywhere] aria-[current=true]:!border-lime sm:px-6">
          <Expandable
            // Open for a direct link, a QR code for the door, or once problems at the door can be reported.
            defaultOpen={focused === order.id || Boolean(order.qrSvg && order.status === "delivered") || item.claimReasons.includes("turned_away")}
            summaryClassName="!py-4"
            bodyClassName="space-y-5 border-t border-line py-5"
            summary={<>
              <span className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
                {event}
                <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 sm:max-w-[45%] sm:shrink-0 sm:flex-col sm:items-end sm:text-right">
                  {amount}{chip}
                </span>
              </span>
              {notes.map(note => <span key={note} className="mt-3 block max-w-3xl text-sm leading-6 text-white/85">{note}</span>)}
            </>}
          >
            {hasActions && <div className="max-w-xl space-y-4 border-b border-line pb-5">{actions}</div>}
            {details}
          </Expandable>
        </article>
      )
    }

    return (
      <article {...article} className="tt-card min-w-0 scroll-mt-28 !border-warning/60 [overflow-wrap:anywhere] aria-[current=true]:!border-lime">
        <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
          <div className="min-w-0 space-y-4 p-4 sm:p-6">
            {chip}
            {event}
            {deadline && (
              <div>
                <p className={`flex items-start gap-2 text-lg font-bold leading-6 ${urgent ? "text-danger" : "text-warning"}`}>
                  <Clock aria-hidden className="mt-0.5 size-5 shrink-0" />
                  <time dateTime={deadline}>{ui(order.status === "claim_open" ? "orders.replyBy" : "orders.sendBy", { deadline: when(deadline) })}</time>
                </p>
                <p className="mt-1 text-sm leading-6 text-white/85">{ui(order.status === "claim_open" ? "orders.replyLate" : "orders.sendLate")}</p>
              </div>
            )}
            {notes.map(note => <p key={note} className="text-sm leading-6 text-white/85">{note}</p>)}
            {amount}
          </div>
          <div className="min-w-0 space-y-4 border-t border-dashed border-[#636468] p-4 sm:p-6 lg:border-l lg:border-t-0">{actions}</div>
        </div>
        <Expandable
          className="border-t border-line px-4 sm:px-6"
          defaultOpen={focused === order.id}
          summary={<span className="text-sm font-semibold text-white">{ui("orders.details")}</span>}
          bodyClassName="pb-5 pt-2"
        >
          {details}
        </Expandable>
      </article>
    )
  }

  const everEmpty = !focused && !filtered && role === "all" && total === 0

  return (
    <Page width="wide">
      <nav className="flex flex-wrap items-center justify-between gap-x-4">
        {focused
          ? <BackLink href={historyPath} label={copy.reset} />
          : <BackLink href="/resale" label={sellerCopy(locale).market} />}
        <Link href="/resale/sell#my-listings" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:text-lime">
          {sellerCopy(locale).myListings}<ArrowUpRight aria-hidden className="size-4 text-lime" />
        </Link>
      </nav>
      <PageHeader
        title={mvp("orders")}
        description={everEmpty ? undefined : ui("orders.intro")}
        meta={!focused && claimCount > 0 && status !== "claims" && (
          <Link href={`${historyPath}?${new URLSearchParams({ ...(role !== "all" && { role }), status: "claims" })}`} className="tt-chip min-h-11 px-4 hover:underline" data-tone="danger">
            <span aria-hidden className="tt-dot" />{ui("orders.openClaims", { count: claimCount })}
          </Link>
        )}
      />

      {justPaid && (
        <p role="status" className={`mb-6 flex items-center gap-2 border-l-2 bg-surface p-4 text-sm font-semibold text-white ${justPaidFound ? "border-lime" : "border-warning"}`}>
          {justPaidFound && <CheckCircle2 aria-hidden className="size-5 shrink-0 text-lime" />}
          {justPaidFound ? tRoot("checkoutSuccess") : tRoot("checkoutPending")}
        </p>
      )}

      {todo.length > 0 && (
        <section className="mb-10">
          <SectionTitle>{ui("orders.todo")}</SectionTitle>
          <Handoff stagger className="grid gap-4">
            {todo.map(item => <OrderRow key={item.data.id} item={item} />)}
          </Handoff>
        </section>
      )}

      {!focused && !everEmpty && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="-mx-1 max-w-full overflow-x-auto px-1 pb-1">
            <TabPill
              label={mvp("orders")}
              value={role}
              items={(["all", "buyer", "seller"] as const).map(tab => ({ value: tab, label: copy[tab], href: historyUrl(tab) }))}
            />
          </div>
          {/* A handful of orders is quicker to read than to search. */}
          {(filtered || total > 4) && <form action={historyPath} method="get" role="search" key={historyUrl(role)}
            className="flex flex-wrap items-center gap-2">
            {role !== "all" && <input type="hidden" name="role" value={role} />}
            <SearchExpand name="q" defaultValue={q} maxLength={100} label={copy.search} placeholder={copy.search} openWidth="15rem" />
            <label className="sr-only" htmlFor="order-status">{copy.status}</label>
            <select id="order-status" name="status" className="tt-field !w-auto" defaultValue={status}>
              {(["any", "active", "claims", "closed"] as const).map(value =>
                <option key={value} value={value}>{copy[value]}</option>
              )}
            </select>
            <button className="tt-secondary">{copy.apply}</button>
          </form>}
        </div>
      )}
      {filtered && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 text-sm text-muted">
          {ui("orders.results", { count: total })}
          <Link href={historyPath} className="inline-flex min-h-11 items-center font-semibold text-lime">{copy.reset}</Link>
        </p>
      )}

      {!items.length && !justPaid && (
        <div className={everEmpty ? undefined : "mt-6"}>
          {focused || filtered ? (
            <EmptyState title={copy.empty} action={<Link href={historyPath} className="tt-secondary">{copy.reset}</Link>} />
          ) : (
            <EmptyState
              icon={Inbox}
              title={role === "buyer" ? t("emptyPurchases") : role === "seller" ? t("emptySales") : ui("orders.emptyTitle")}
              description={ui("orders.emptyHint")}
              action={<>
                {role !== "seller" && <Link href="/resale" className="tt-primary">{ui("orders.browse")}</Link>}
                {role !== "buyer" && <Link href="/resale/sell" className={role === "seller" ? "tt-primary" : "tt-secondary"}>{ui("orders.sell")}</Link>}
              </>}
            />
          )}
        </div>
      )}
      {(["buyer", "seller"] as const).map(side => {
        const rows = rest.filter(({ data }) => data.role === side)
        return rows.length > 0 && (
          <section key={side} className={focused ? undefined : "mt-8"}>
            <SectionTitle>{copy[side]}</SectionTitle>
            <Handoff stagger className="grid gap-3">
              {rows.map(item => <OrderRow key={item.data.id} item={item} />)}
            </Handoff>
          </section>
        )
      })}
      {pages > 1 && (
        <nav className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5" aria-label={copy.page}>
          {page > 1 && <Link href={historyUrl(role, page - 1)} className="tt-secondary">{copy.previous}</Link>}
          <span className="tt-mono text-sm text-muted">{copy.page} {page} / {pages}</span>
          {page < pages && <Link href={historyUrl(role, page + 1)} className="tt-secondary">{copy.next}</Link>}
        </nav>
      )}
    </Page>
  )
}
