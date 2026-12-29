// lib/notifications/subjects/resaleOrder.ts
//
// Pure: who should know what about a resale order, read only from the order
// as it is now. Every step of the sale can call the same function again; the
// planner only announces what is new and closes what is done.
// Tested in scripts/test-notifications.mjs.
import type { DesiredNotification } from "@/lib/notifications/plan"
import type { IExternalResaleOrder } from "@/models/ExternalResaleOrder"

const HOUR = 60 * 60 * 1000

type Id = { toString(): string }

export type ResaleOrderFacts = Pick<
  IExternalResaleOrder,
  | "status" | "deliveryMethod" | "currency" | "buyerTotal" | "sellerProceeds"
  | "eventStartsAt" | "paidAt" | "transferDeadlineAt" | "transferSentAt"
  | "buyerConfirmedAt" | "qrReleasedAt" | "payoutEligibleAt" | "paidOutAt"
  | "refundStartedAt" | "refundedAt" | "refundReason" | "stripeRefundId"
  | "stripeRefundStatus" | "stripeDisputeId" | "stripeDisputeStatus"
  | "stripeDisputeBlocked" | "transferReviewRequired" | "transferReviewStatus"
  | "transferReviewNote" | "transferReviewedAt" | "sellerEvidenceAt"
  | "payoutError" | "buyerApprovedNoticeDeliveryStatus" | "buyerNoticeWaivedAt"
> & {
  _id: Id
  buyerId: Id
  sellerId: Id
  claim: Pick<
    NonNullable<IExternalResaleOrder["claim"]>,
    "state" | "openedAt" | "openedBy" | "sellerRespondedAt" | "sellerResponseDeadlineAt" | "decidedAt"
  > | null
}

const FAILED_NOTICE = ["bounced", "failed", "suppressed", "canceled", "complained"]
// Stripe is waiting for the platform's answer.
const DISPUTE_NEEDS_ANSWER = ["needs_response", "warning_needs_response"]

export function resaleOrderNotifications(
  order: ResaleOrderFacts,
  listing: { eventName: string, timeZone: string },
  now: Date,
): DesiredNotification[] {
  // Nothing happened yet: a checkout that may never be paid.
  if (!order.paidAt) return []

  const id = order._id.toString()
  const buyer = order.buyerId.toString()
  const seller = order.sellerId.toString()
  const orderHref = `/resale/other-app-tickets?order=${id}#order-${id}`
  const claimsHref = `/dashboard/admin/resale-claims?order=${id}`
  const salesHref = `/dashboard/admin/tocktrade?order=${id}#sales`
  const base = { event: listing.eventName, timeZone: listing.timeZone }
  const iso = (date: Date | null | undefined) => date?.toISOString() ?? null

  const list: DesiredNotification[] = []
  const add = (
    to: string,
    name: string,
    type: DesiredNotification["type"],
    href: string,
    at: Date | null | undefined,
    extra: Pick<DesiredNotification, "action" | "dueAt" | "params"> = {},
  ) => list.push({ to, name, type, href, at: at ?? null, ...extra, params: { ...base, ...extra.params } })

  const { claim, status } = order
  const qr = order.deliveryMethod === "bearer_qr"
  const refunding = Boolean(order.refundStartedAt || order.refundedAt)
  const claimOpen = status === "claim_open"
  // The payment arrived after the ticket was gone: the seller never had a sale.
  const neverSold = order.refundReason === "reservation_expired" ||
    order.refundReason === "listing_sold_to_another_buyer"
  // Nobody has to do anything about the ticket itself any more.
  const frozen = refunding || Boolean(order.stripeDisputeBlocked)
  const reviewed = Boolean(order.transferReviewRequired)
  const reviewStatus = order.transferReviewStatus ?? null
  const held = status === "transfer_sent" || status === "delivered"

  // ---- Buyer ----
  if (!neverSold) {
    add(buyer, "buyer:paid", qr ? "buyerQrReady" : "buyerPaid", orderHref, order.paidAt,
      { params: { deadlineAt: iso(order.transferDeadlineAt) } })
  }

  if (status === "transfer_sent" && !order.buyerConfirmedAt && !frozen &&
    (!reviewed || reviewStatus === "pending" || reviewStatus === "approved")) {
    const approved = reviewed && reviewStatus === "approved"
    // Read from the clock, so the scheduled job brings it back in time.
    const reminders = [
      new Date(order.eventStartsAt.getTime() - 3 * HOUR),
      new Date(order.payoutEligibleAt.getTime() - 24 * HOUR),
    ].filter(at => at <= now && at > (order.transferReviewedAt ?? order.transferSentAt ?? now))
    const reminder = reminders.sort((a, b) => b.getTime() - a.getTime())[0]
    add(buyer, "buyer:confirm",
      reminder ? "buyerConfirmReminder" : approved ? "buyerTransferApproved" : "buyerTransferSent",
      orderHref,
      reminder ?? (approved ? order.transferReviewedAt : order.transferSentAt),
      {
        action: true,
        dueAt: order.payoutEligibleAt,
        params: { deadlineAt: iso(order.payoutEligibleAt) },
      })
  }

  if (claimOpen && claim?.state === "needs_review" && !refunding) {
    if (claim.openedBy === "rules") {
      add(buyer, "buyer:hold", "buyerOnHold", orderHref, claim.openedAt)
    } else {
      add(buyer, "buyer:claim", "buyerClaimInReview", orderHref, claim.sellerRespondedAt ?? claim.openedAt)
    }
  }
  if (claim?.state === "resolved_seller" && claim.openedBy !== "rules") {
    add(buyer, "buyer:claim", "buyerClaimDeclined", orderHref, claim.decidedAt)
  }

  if (refunding) {
    add(buyer, "buyer:refund", order.refundedAt ? "buyerRefunded" : "buyerRefundStarted", orderHref,
      order.refundedAt ?? order.refundStartedAt,
      { params: { amount: order.buyerTotal, currency: order.currency } })
  }

  // ---- Seller ----
  if (!neverSold) {
    if (qr) {
      add(seller, "seller:sold", "sellerSoldQr", orderHref, order.paidAt,
        { params: { amount: order.sellerProceeds, currency: order.currency } })
    } else if (status === "awaiting_transfer" && !frozen) {
      const due = order.transferDeadlineAt
      const reminder = due ? new Date(due.getTime() - 3 * HOUR) : null
      // A problem reported before the transfer was decided for them: go on.
      const since = claim?.decidedAt ?? order.paidAt
      const soon = Boolean(reminder && reminder > since && reminder <= now)
      add(seller, "seller:transfer", soon ? "sellerTransferReminder" : "sellerSold", orderHref,
        soon ? reminder : since,
        {
          action: true,
          dueAt: due,
          params: { deadlineAt: iso(due), amount: order.sellerProceeds, currency: order.currency },
        })
    }

    // Same rule as canResubmitTransferProof (externalResaleSerialize.ts).
    if (reviewed && held && !frozen && (!claim || claim.state === "resolved_seller") &&
      (reviewStatus === "rejected" || reviewStatus === "sent_only")) {
      add(seller, "seller:proof", reviewStatus === "rejected" ? "sellerProofRejected" : "sellerProofSentOnly",
        orderHref, order.transferReviewedAt,
        { action: true, params: { note: order.transferReviewNote ?? null } })
    }
    if (reviewed && reviewStatus === "approved") {
      add(seller, "seller:approved", "sellerProofApproved", orderHref, order.transferReviewedAt,
        { params: { payoutAt: iso(order.payoutEligibleAt) } })
    }
    if (order.buyerConfirmedAt) {
      add(seller, "seller:confirmed", "sellerBuyerConfirmed", orderHref, order.buyerConfirmedAt,
        { params: { payoutAt: iso(order.payoutEligibleAt) } })
    }

    if (claimOpen && !refunding && claim?.state === "awaiting_seller") {
      add(seller, "seller:claim", "sellerClaimReply", orderHref, claim.openedAt, {
        action: true,
        dueAt: claim.sellerResponseDeadlineAt,
        params: { deadlineAt: iso(claim.sellerResponseDeadlineAt) },
      })
    }
    if (claimOpen && !refunding && claim?.state === "needs_review" && claim.openedBy === "rules") {
      add(seller, "seller:hold", "sellerOnHold", orderHref, claim.openedAt)
    }

    if (claim?.state === "resolved_seller" && claim.openedBy !== "rules") {
      add(seller, "seller:outcome", "sellerClaimWon", orderHref, claim.decidedAt)
    } else if (claim?.state === "resolved_buyer") {
      add(seller, "seller:outcome", "sellerClaimLost", orderHref, claim.decidedAt)
    } else if (refunding) {
      add(seller, "seller:outcome", "sellerSaleCancelled", orderHref, order.refundStartedAt ?? order.refundedAt)
    }

    if (order.stripeDisputeBlocked && !order.paidOutAt && !refunding) {
      add(seller, `seller:dispute:${order.stripeDisputeId}`, "sellerDispute", orderHref, null)
    }
    if (order.paidOutAt) {
      add(seller, "seller:paid", "sellerPaidOut", orderHref, order.paidOutAt,
        { params: { amount: order.sellerProceeds, currency: order.currency } })
    } else if (order.payoutError === "seller_payout_account_not_ready" && !frozen && !claimOpen) {
      add(seller, "seller:payout", "sellerPayoutBlocked", "/resale/sell#payout-setup", null,
        { action: true, params: { amount: order.sellerProceeds, currency: order.currency } })
    }
  }

  // ---- Admins ----
  if (reviewed && held && reviewStatus === "pending" && !frozen) {
    add("admins", "admin:proof", "adminProofReview", `${claimsHref}&queue=proof`, order.sellerEvidenceAt,
      { action: true, dueAt: order.eventStartsAt > now ? order.eventStartsAt : null })
  }
  if (claimOpen && claim?.state === "needs_review" && !refunding) {
    add("admins", "admin:claim", "adminClaimReview", `${claimsHref}&queue=needs_review`,
      claim.sellerRespondedAt ?? claim.openedAt, { action: true })
  }
  if (refunding && !order.refundedAt && ["failed", "canceled"].includes(order.stripeRefundStatus ?? "")) {
    add("admins", `admin:refund:${order.stripeRefundId}`, "adminRefundFailed", salesHref, null,
      { action: true, params: { amount: order.buyerTotal, currency: order.currency } })
  }
  if (DISPUTE_NEEDS_ANSWER.includes(order.stripeDisputeStatus ?? "")) {
    add("admins", `admin:dispute:${order.stripeDisputeId}`, "adminDispute", salesHref, null,
      { action: true, params: { amount: order.buyerTotal, currency: order.currency } })
  }
  if (order.payoutError && !order.paidOutAt && !frozen && !claimOpen &&
    !["seller_payout_account_not_ready", "stripe_dispute"].includes(order.payoutError)) {
    add("admins", "admin:payout", "adminPayoutFailed", salesHref, null,
      { action: true, params: { amount: order.sellerProceeds, currency: order.currency, reason: order.payoutError } })
  }
  // The buyer never got the email that starts their time to report a
  // problem, so the payout waits for a person.
  if (held && !frozen && !order.buyerNoticeWaivedAt &&
    FAILED_NOTICE.includes(order.buyerApprovedNoticeDeliveryStatus ?? "")) {
    add("admins", "admin:notice", "adminNoticeFailed", salesHref, null, { action: true })
  }

  return list
}
