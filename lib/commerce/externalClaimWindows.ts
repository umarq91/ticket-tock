// lib/commerce/externalClaimWindows.ts
//
// Tickets from other apps: which problems the buyer can report, and when.
// - transfer_not_received: transfers only, before the event starts; while
//   the buyer hasn't confirmed, also until 24 hours after the start, and
//   for sales under the confirmation rule (lib/commerce/externalOrderRules.ts)
//   until the order goes to admin review
// - turned_away, ticket_invalid, other: from the event start until 24
//   hours after
// - wrong_event (wrong date or event): any time until the seller is paid
// Opening a report sets the order to "claim_open", which stops its payout
// until the report is decided (lib/commerce/externalResale.ts).
// While an automatic review is open (the buyer never confirmed), the buyer
// can still confirm receipt or report: canConfirmReceived and
// canReportDuringReview.
//
// Pure (no database): tested in scripts/test-other-app-protections.mjs.

import {
  CONFIRMATION_REVIEW_AFTER_START_HOURS,
} from "@/lib/commerce/externalOrderRules"
import type {
  ExternalClaimReason,
  IExternalResaleOrder,
} from "@/models/ExternalResaleOrder"

type ClaimFacts = Pick<
  IExternalResaleOrder,
  | "status"
  | "claim"
  | "deliveryMethod"
  | "eventStartsAt"
> &
  Partial<
    Pick<
      IExternalResaleOrder,
      "confirmationRequiredAt" | "eventEndsAt" | "transferReviewRequired" | "payoutEligibleAt" | "buyerApprovedNoticeDeliveredAt" | "transferSentAt"
    >
  >

// Reasons a buyer can give while an automatic review is open.
const REVIEW_REPORT_REASONS: ExternalClaimReason[] = [
  "transfer_not_received",
  "wrong_event",
  "other",
]

function isAutomaticReview(
  order: Pick<
    IExternalResaleOrder,
    | "status"
    | "claim"
  >,
) {
  return (
    order.status ===
    "claim_open" &&
    order.claim?.openedBy ===
    "rules" &&
    order.claim.state ===
    "needs_review"
  )
}

// Buyer: "I accepted the transfer" (also during an automatic review).
export function canConfirmReceived(
  order: Pick<
    IExternalResaleOrder,
    | "status"
    | "claim"
    | "deliveryMethod"
    | "eventEndsAt"
  > & Partial<Pick<IExternalResaleOrder, "transferReviewRequired" | "buyerConfirmedAt">>,
) {
  return (
    !(order.transferReviewRequired && order.buyerConfirmedAt) &&
    order.deliveryMethod ===
    "platform_transfer" &&
    (
      [
        ...(order.eventEndsAt ? [] : ["awaiting_transfer"]),
        "transfer_sent",
      ].includes(order.status) ||
      (!order.transferReviewRequired && isAutomaticReview(order))
    )
  )
}

// Buyer reports a problem while an automatic review is open.
export function canReportDuringReview(
  order: Pick<
    IExternalResaleOrder,
    | "status"
    | "claim"
  >,
  reason: ExternalClaimReason,
) {
  return (
    isAutomaticReview(order) &&
    REVIEW_REPORT_REASONS.includes(
      reason,
    )
  )
}

// Every reason the buyer can report right now (the app and website show
// only these).
export function buyerClaimReasons(
  order: ClaimFacts,
  reasons: readonly ExternalClaimReason[],
  now = new Date(),
) {
  return reasons.filter(
    (reason) =>
      canOpenClaim(
        order,
        reason,
        now,
      ) ||
      canReportDuringReview(
        order,
        reason,
      ),
  )
}

const HOUR =
  60 * 60 * 1000

// Door problems: from event start until this long after.
const DOOR_CLAIM_WINDOW_HOURS =
  24

// The last report was decided for the seller before they sent the ticket, so
// it says nothing about the ticket the buyer then got: they can report again.
function isAboutEarlierTransfer(order: ClaimFacts) {
  return Boolean(
    order.transferReviewRequired && order.claim?.state === "resolved_seller" &&
    order.claim.decidedAt && order.transferSentAt && order.transferSentAt > order.claim.decidedAt,
  )
}

export function canOpenClaim(
  order: ClaimFacts,
  reason: ExternalClaimReason,
  now = new Date(),
) {
  if (order.claim && !isAboutEarlierTransfer(order)) {
    return false
  }

  if (order.transferReviewRequired) {
    if (!["awaiting_transfer", "transfer_sent", "delivered", "payout_due"].includes(order.status) ||
        !order.payoutEligibleAt || (order.buyerApprovedNoticeDeliveredAt && now >= order.payoutEligibleAt)) return false
    if (reason === "transfer_not_received" || reason === "wrong_event" || reason === "other") return true
    return now >= order.eventStartsAt
  }

  // Wrong date or event: any time until the seller is paid, including once
  // the payout is due (opening it takes the order out of the payout list).
  if (reason === "wrong_event") {
    return [
      "awaiting_transfer",
      "transfer_sent",
      "delivered",
      "payout_due",
    ].includes(order.status)
  }

  if (
    ![
      "awaiting_transfer",
      "transfer_sent",
      "delivered",
    ].includes(order.status)
  ) {
    return false
  }

  if (
    reason ===
    "transfer_not_received"
  ) {
    if (
      order.deliveryMethod !==
      "platform_transfer"
    ) {
      return false
    }

    // Before the start, as always (also after confirming by mistake).
    if (now < order.eventStartsAt) {
      return true
    }

    if (
      ![
        "awaiting_transfer",
        "transfer_sent",
      ].includes(order.status)
    ) {
      return false
    }

    // Not confirmed yet: under the rule, until the order goes to review
    // (which the buyer can still report to); older sales, until 24 hours
    // after the start.
    return (
      (
        order.status ===
        "transfer_sent" &&
        Boolean(
          order.confirmationRequiredAt,
        )
      ) ||
      now.getTime() <
      order.eventStartsAt.getTime() +
      CONFIRMATION_REVIEW_AFTER_START_HOURS *
      HOUR
    )
  }

  // New orders: the buyer may report issues through the full protection
  // period. Historical orders retain their original 24-hour window.
  const claimUntil = order.eventEndsAt
    ? order.eventEndsAt.getTime() + 72 * HOUR
    : order.eventStartsAt.getTime() + DOOR_CLAIM_WINDOW_HOURS * HOUR
  return now >= order.eventStartsAt && now.getTime() <= claimUntil
}
