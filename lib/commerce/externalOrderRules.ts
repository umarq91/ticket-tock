// lib/commerce/externalOrderRules.ts
//
// Tickets from other apps on TockTrade: when a sale may be paid out, when it
// goes to admin review instead, when the buyer is reminded, and the exact
// conditions each status change checks in the database. Every change is a
// single conditional update ("change it only if it is still in this state"),
// so a refund, a buyer's report and an admin's "Mark as paid" can never
// overwrite each other: whichever comes second finds the order changed and
// does nothing.
//
// The rule (all countries):
// - A transfer is paid out only once the buyer confirmed receiving it, or a
//   claim about it was decided for the seller. QR tickets are delivered when
//   the buyer pays, as before.
// - When the seller taps "sent", the buyer is reminded to confirm or report
//   a problem, and again before the event.
// - If the buyer still hasn't answered 24 hours after the event starts, the
//   order goes to admin review (Admin → Resale claims) with the money held.
//   The buyer can still confirm or report while it's there.
//
// Orders marked sent before this rule existed have no
// confirmationRequiredAt. Nothing about them changes automatically: no
// reminders, no review, no refund, and they still become "payout due" as
// before. Only "Mark as paid" refuses them while the buyer hasn't confirmed,
// until the founder decides what to do with them.
//
// Pure (no database): the filters are tested in
// scripts/test-other-app-protections.mjs.

import { OPEN_RESALE_CURRENCIES } from "@/lib/commerce/resaleRules"
import type {
  IExternalResaleOrder,
} from "@/models/ExternalResaleOrder"

const MINUTE =
  60 * 1000

const HOUR =
  60 * MINUTE

// The buyer has until this long after the event starts to confirm or report
// before the order goes to admin review.
export const CONFIRMATION_REVIEW_AFTER_START_HOURS =
  24

// The second reminder: within this long before the event starts...
export const EVENT_REMINDER_BEFORE_START_HOURS =
  3

// ...and at least this long after the first one.
export const EVENT_REMINDER_MIN_GAP_MINUTES =
  30

// What the database stores for an automatic review.
export const AUTO_REVIEW_DESCRIPTION =
  "Opened automatically: the seller marked the transfer as sent, but the buyer did not confirm receiving it or report a problem within 24 hours of the event start."

type Filter =
  Record<string, unknown>

type OrderFacts = Pick<
  IExternalResaleOrder,
  | "status"
  | "deliveryMethod"
  | "buyerConfirmedAt"
  | "claim"
  | "confirmationRequiredAt"
>

// The ticket is known to have reached the buyer: a QR code (released when
// they paid), the buyer's own confirmation, or a claim decided for the
// seller (by the rules or an admin).
export const DELIVERY_ACCEPTED_CONDITIONS: Filter[] = [
  {
    deliveryMethod:
      "bearer_qr",
  },
  {
    buyerConfirmedAt: {
      $ne: null,
    },
  },
  {
    "claim.state":
      "resolved_seller",
  },
]

export function isDeliveryAccepted(
  order: Pick<
    OrderFacts,
    | "deliveryMethod"
    | "buyerConfirmedAt"
    | "claim"
  >,
) {
  return (
    order.deliveryMethod ===
    "bearer_qr" ||
    Boolean(order.buyerConfirmedAt) ||
    order.claim?.state ===
    "resolved_seller"
  )
}

// Marked sent before the rule existed and never confirmed: waits for the
// founder's decision (see the top of this file).
export function isLegacyUnconfirmedTransfer(
  order: Pick<
    OrderFacts,
    | "deliveryMethod"
    | "buyerConfirmedAt"
    | "claim"
    | "confirmationRequiredAt"
  >,
) {
  return (
    order.deliveryMethod ===
    "platform_transfer" &&
    !order.confirmationRequiredAt &&
    !isDeliveryAccepted(order)
  )
}

// New contracts require independently reviewed completed transfer and a buyer
// notice, even if the buyer confirmed. If the notice could not be delivered,
// an admin who decides for the seller after approving the proof replaces it
// (buyerNoticeWaivedAt, set by the claim decision route).
export const REVIEWED_TRANSFER_CONDITIONS: Filter = {
  transferReviewRequired: true,
  transferReviewStatus: "approved",
  sellerEvidenceAt: { $ne: null },
  $or: [
    { buyerApprovedNoticeAt: { $ne: null }, buyerApprovedNoticeDeliveredAt: { $ne: null } },
    { buyerNoticeWaivedAt: { $ne: null } },
  ],
}
const PREVIOUS_CONTRACT: Filter = { transferReviewRequired: { $ne: true } }

// Never refunded, never being refunded.
const NOT_REFUNDING: Filter = {
  refundStartedAt: null,
  refundedAt: null,
  stripeDisputeBlocked: { $ne: true },
}

// Held money that may become "payout due" once its date has come (the test
// site's "release now" shortcut uses this without the date).
export function payableHeldFilter(
  heldListingIds: unknown[],
): Filter {
  return {
    listingId: {
      $nin:
        heldListingIds,
    },
    ...NOT_REFUNDING,
    $or: [
      {
        status: { $in: ["transfer_sent", "delivered"] },
        ...REVIEWED_TRANSFER_CONDITIONS,
      },
      // Delivered and accepted under the previous contract.
      {
        ...PREVIOUS_CONTRACT,
        status:
          "delivered",
        $or:
          DELIVERY_ACCEPTED_CONDITIONS,
        $and: [{ $or: [
          { eventEndsAt: null },
          { sellerEvidenceAt: { $ne: null } },
        ] }],
      },
      // Older transfers: exactly as before the rule, so deploying it
      // doesn't change them. "Mark as paid" still refuses them.
      {
        ...PREVIOUS_CONTRACT,
        status: {
          $in: [
            "delivered",
            "transfer_sent",
          ],
        },
        deliveryMethod:
          "platform_transfer",
        confirmationRequiredAt:
          null,
        eventEndsAt: null,
      },
    ],
  }
}

// The 5-day rule: held money becomes "payout due".
export function payoutDueFilter(
  now: Date,
  heldListingIds: unknown[],
): Filter {
  return {
    ...payableHeldFilter(
      heldListingIds,
    ),
    payoutEligibleAt: {
      $lte: now,
    },
  }
}

// Which sellers Stripe can pay now: only when due, never while a refund is
// under way or done, never for a transfer the buyer hasn't confirmed, only in
// an open market's currency, and not waiting to retry a refused payout.
export function payoutStartFilter(now: Date): Filter {
  return {
    status: "payout_due",
    currency: { $in: OPEN_RESALE_CURRENCIES },
    paidOutAt: null,
    payoutEligibleAt: { $lte: now },
    sellerEvidenceAt: { $ne: null },
    ...NOT_REFUNDING,
    $and: [
      { $or: [REVIEWED_TRANSFER_CONDITIONS, { ...PREVIOUS_CONTRACT, $or: DELIVERY_ACCEPTED_CONDITIONS }] },
      { $or: [{ payoutRetryAt: null }, { payoutRetryAt: { $lte: now } }] },
    ],
  }
}

// Started, but Stripe's answer never arrived: checked again after a while.
export function payoutUnfinishedFilter(now: Date): Filter {
  return {
    status: "payout_processing",
    payoutStartedAt: { $lte: new Date(now.getTime() - 10 * MINUTE) },
  }
}

// Step 1 of a refund: lock the order so it can't be paid out. `expect` adds
// the state the caller decided on (for example "still awaiting_transfer").
export function refundLockFilter(
  orderId: unknown,
  expect: Filter = {},
): Filter {
  return {
    _id: orderId,
    paidAt: {
      $ne: null,
    },
    paidOutAt:
      null,
    ...NOT_REFUNDING,
    $and: [
      {
        status: {
          $nin: [
            "pending_payment",
            "expired",
            "refunded",
            "payout_processing",
            "paid_out",
          ],
        },
      },
      expect,
    ],
  }
}

// A refund that was locked earlier but not finished (for example Stripe was
// unreachable): it is finished on the next attempt. Stripe's idempotency key
// makes sure the buyer is refunded once.
export function refundResumeFilter(
  orderId: unknown,
): Filter {
  return {
    _id: orderId,
    paidOutAt:
      null,
    refundedAt:
      null,
    refundStartedAt: {
      $ne: null,
    },
    stripeDisputeBlocked: { $ne: true },
  }
}

// The buyer hasn't answered 24 hours after the start: admin review.
export function confirmationReviewFilter(
  now: Date,
): Filter {
  return {
    ...PREVIOUS_CONTRACT,
    status:
      "transfer_sent",
    deliveryMethod:
      "platform_transfer",
    confirmationRequiredAt: {
      $ne: null,
    },
    buyerConfirmedAt:
      null,
    claim:
      null,
    ...NOT_REFUNDING,
    eventStartsAt: {
      $lte: new Date(
        now.getTime() -
        CONFIRMATION_REVIEW_AFTER_START_HOURS *
        HOUR,
      ),
    },
  }
}

export function confirmationReviewClaim(
  now: Date,
) {
  return {
    state:
      "needs_review" as const,
    reason:
      "transfer_not_received" as const,
    description:
      AUTO_REVIEW_DESCRIPTION,
    openedAt:
      now,
    sellerResponse:
      null,
    sellerRespondedAt:
      null,
    // Nothing is asked of the seller: an admin decides.
    sellerResponseDeadlineAt:
      now,
    aiSummary:
      null,
    aiRecommendation:
      null,
    decidedAt:
      null,
    decidedBy:
      null,
    decisionNote:
      null,
    openedBy:
      "rules" as const,
  }
}

// Waiting for the buyer, under the rule (older orders get no reminders).
function waitingForBuyer(): Filter {
  return {
    ...PREVIOUS_CONTRACT,
    status:
      "transfer_sent",
    deliveryMethod:
      "platform_transfer",
    confirmationRequiredAt: {
      $ne: null,
    },
    buyerConfirmedAt:
      null,
    claim:
      null,
    ...NOT_REFUNDING,
  }
}

export type BuyerReminderKind =
  | "sent"
  | "event"

// Reminders are claimed (the time is written) before they are sent, with
// these filters, so a rerun or a second server never sends one twice.
export function buyerReminderFilter(
  kind: BuyerReminderKind,
  now: Date,
  orderId?: unknown,
): Filter {
  const base = {
    ...(orderId === undefined
      ? {}
      : {
        _id: orderId,
      }),
    ...waitingForBuyer(),
  }

  if (kind === "sent") {
    return {
      ...base,
      sentReminderAt:
        null,
    }
  }

  return {
    ...base,
    eventReminderAt:
      null,
    sentReminderAt: {
      $ne: null,
      $lte: new Date(
        now.getTime() -
        EVENT_REMINDER_MIN_GAP_MINUTES *
        MINUTE,
      ),
    },
    eventStartsAt: {
      $gt: now,
      $lte: new Date(
        now.getTime() +
        EVENT_REMINDER_BEFORE_START_HOURS *
        HOUR,
      ),
    },
  }
}

// --- Buyer and seller actions --------------------------------------------

// Seller: "I've sent the transfer". Not once the deadline has passed (the
// buyer is being refunded) or a refund has started.
export function markSentFilter(
  orderId: unknown,
  sellerId: unknown,
  now: Date,
): Filter {
  return {
    _id: orderId,
    sellerId,
    status:
      "awaiting_transfer",
    transferDeadlineAt: {
      $gt: now,
    },
    ...NOT_REFUNDING,
  }
}

// Buyer: "I accepted the transfer", before review...
export function confirmReceivedFilter(
  orderId: unknown,
  buyerId: unknown,
): Filter {
  return {
    _id: orderId,
    buyerId,
    status: {
      $in: [
        "awaiting_transfer",
        "transfer_sent",
      ],
    },
    ...NOT_REFUNDING,
    $and: [{ $or: [PREVIOUS_CONTRACT, { buyerConfirmedAt: null }] }],
    $or: [
      { eventEndsAt: null },
      { status: "transfer_sent", sellerEvidenceAt: { $ne: null } },
    ],
  }
}

// ...or during an automatic review (it then closes for the seller).
export function confirmDuringReviewFilter(
  orderId: unknown,
  buyerId: unknown,
): Filter {
  return {
    ...PREVIOUS_CONTRACT,
    _id: orderId,
    buyerId,
    status:
      "claim_open",
    "claim.openedBy":
      "rules",
    "claim.state":
      "needs_review",
    ...NOT_REFUNDING,
  }
}

// Buyer reports a problem: only if the order is still in the state the
// report was checked against. `earlierDecidedAt`: when their report from before
// the transfer was decided for the seller, if there was one (see canOpenClaim).
export function openClaimFilter(
  orderId: unknown,
  buyerId: unknown,
  status: string,
  earlierDecidedAt: Date | null = null,
): Filter {
  return {
    _id: orderId,
    buyerId,
    status,
    ...(earlierDecidedAt
      ? { "claim.state": "resolved_seller", "claim.decidedAt": earlierDecidedAt }
      : { claim: null }),
    ...NOT_REFUNDING,
  }
}

// Buyer reports a problem while an automatic review is open: their report
// replaces the automatic note and an admin still decides.
export function reportDuringReviewFilter(
  orderId: unknown,
  buyerId: unknown,
): Filter {
  return {
    _id: orderId, buyerId, status: "claim_open",
    "claim.openedBy": "rules", "claim.state": "needs_review",
    ...NOT_REFUNDING,
  }
}

export function respondClaimFilter(
  orderId: unknown,
  sellerId: unknown,
): Filter {
  return {
    _id: orderId,
    sellerId,
    status:
      "claim_open",
    "claim.state":
      "awaiting_seller",
    ...NOT_REFUNDING,
  }
}

// A claim being decided (by the rules or an admin): still open.
export function openClaimDecisionFilter(
  orderId: unknown,
  states: string[] = [
    "awaiting_seller",
    "needs_review",
  ],
): Filter {
  return {
    _id: orderId,
    status:
      "claim_open",
    "claim.state": {
      $in: states,
    },
    ...NOT_REFUNDING,
  }
}

// A problem was reported before the seller sent anything. Decided for the
// seller, the sale goes back to waiting for the transfer: it can only be paid
// with approved proof, and only then can the seller still upload it.
export const NO_TRANSFER_PROOF: Filter = {
  deliveryMethod: "platform_transfer",
  transferReviewRequired: true,
  sellerEvidenceAt: null,
}

export function resubmitTransferProofFilter(orderId: unknown, sellerId: unknown): Filter {
  return {
    _id: orderId, sellerId, transferReviewRequired: true,
    status: { $in: ["transfer_sent", "delivered"] },
    $or: [{ claim: null }, { "claim.state": "resolved_seller" }],
    transferReviewStatus: { $in: ["sent_only", "rejected"] },
    ...NOT_REFUNDING,
  }
}

export function reviewTransferProofFilter(orderId: unknown, evidenceAt: Date): Filter {
  return {
    _id: orderId, transferReviewRequired: true, status: { $in: ["transfer_sent", "delivered"] },
    transferReviewStatus: "pending", sellerEvidenceAt: evidenceAt,
    $or: [{ claim: null }, { "claim.state": "resolved_seller" }],
    ...NOT_REFUNDING,
  }
}

function undeliveredNoticeConditions(now: Date): Filter[] {
  return [
    { buyerApprovedNoticeDeliveredAt: null, buyerApprovedNoticeDeliveryStatus: { $in: ["bounced", "failed", "suppressed", "canceled", "complained"] } },
    // Never sent, or no answer from the email provider a day after approval.
    { buyerApprovedNoticeDeliveredAt: null, transferReviewedAt: { $lte: new Date(+now - 24 * HOUR) } },
  ]
}

// A claim was decided for the seller before the proof was approved, and the
// approval email then failed: the same claim goes back to an admin.
export function undeliveredNoticeAfterDecisionFilter(now: Date): Filter {
  return {
    transferReviewRequired: true, status: { $in: ["transfer_sent", "delivered"] },
    transferReviewStatus: "approved", buyerNoticeWaivedAt: null,
    $or: undeliveredNoticeConditions(now),
    payoutEligibleAt: { $lte: now }, "claim.state": "resolved_seller", ...NOT_REFUNDING,
  }
}

// A claim was decided for the seller, but a day later there is still no good
// proof and the protection deadline has passed: back to an admin, so the
// buyer's money isn't held forever. Proof waiting for review is already in the
// admins' queue.
export function unprovenAfterDecisionFilter(now: Date): Filter {
  const dayAgo = new Date(+now - 24 * HOUR)
  return {
    transferReviewRequired: true, status: { $in: ["transfer_sent", "delivered"] },
    $or: [
      { transferReviewStatus: null },
      { transferReviewStatus: { $in: ["sent_only", "rejected"] }, transferReviewedAt: { $lte: dayAgo } },
    ],
    payoutEligibleAt: { $lte: now },
    "claim.state": "resolved_seller", "claim.decidedAt": { $lte: dayAgo }, ...NOT_REFUNDING,
  }
}

// A sent-only/rejected/unreviewed transfer with no buyer response isn't
// accepted. Escalate expired protection deadlines for human resolution.
export function overdueTransferProofFilter(now: Date): Filter {
  return {
    transferReviewRequired: true, status: { $in: ["transfer_sent", "delivered"] },
    $or: [
      { transferReviewStatus: { $ne: "approved" } },
      ...undeliveredNoticeConditions(now),
    ],
    payoutEligibleAt: { $lte: now }, claim: null, ...NOT_REFUNDING,
  }
}

export function overdueTransferProofClaim(now: Date) {
  return { ...confirmationReviewClaim(now),
    description: "Completed-transfer evidence or buyer notification could not be verified before the protection deadline. Review and resolve manually.",
  }
}

export const ORDER_NOTICE_KINDS = ["sellerPaid", "sellerDeadline", "buyerApproved", "buyerEvent", "buyerFinal"] as const
export type OrderNoticeKind = typeof ORDER_NOTICE_KINDS[number]

export function orderNoticeFilter(kind: OrderNoticeKind, now: Date): Record<string, unknown> {
  const sent = `${kind}NoticeAt`
  const attempt = `${kind}NoticeAttemptAt`
  const seller = kind.startsWith("seller")
  return {
    transferReviewRequired: true, paidAt: { $ne: null }, refundStartedAt: null,
    refundedAt: null, stripeDisputeBlocked: { $ne: true },
    [sent]: null,
    $and: [
      { $or: [{ [attempt]: null }, { [attempt]: { $lte: new Date(+now - 10 * 60000) } }] },
      { $or: [{ claim: null }, { "claim.state": "resolved_seller" }] },
    ],
    ...(seller ? {
      status: "awaiting_transfer",
      transferDeadlineAt: { $gt: now, ...(kind === "sellerDeadline" ? { $lte: new Date(+now + 3 * HOUR) } : {}) },
      ...(kind === "sellerDeadline" ? { sellerPaidNoticeAt: { $ne: null } } : {}),
    } : {
      status: { $in: ["transfer_sent", "delivered"] },
      transferReviewStatus: "approved",
      ...(kind === "buyerEvent" ? {
        buyerApprovedNoticeAt: { $ne: null, $lte: new Date(+now - HOUR) }, buyerConfirmedAt: null,
        eventStartsAt: { $gt: now, $lte: new Date(+now + 3 * HOUR) },
      } : {}),
      ...(kind === "buyerFinal" ? {
        buyerApprovedNoticeAt: { $ne: null, $lte: new Date(+now - HOUR) }, buyerConfirmedAt: null,
        payoutEligibleAt: { $gt: now, $lte: new Date(+now + 24 * HOUR) },
      } : {}),
    }),
  }
}
