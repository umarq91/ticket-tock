// lib/commerce/externalResaleSerialize.ts

// What the app is shown about an order from another platform. Buyer and
// seller see different details; the QR code is only ever sent to the buyer
// of a paid order.

import QRCode from "qrcode"

import {
  buyerClaimReasons,
  canConfirmReceived,
} from "@/lib/commerce/externalClaimWindows"

import { listingTimeZone } from "@/lib/commerce/resaleMarkets"
import type {
  IExternalResaleListing,
} from "@/models/ExternalResaleListing"
import {
  EXTERNAL_CLAIM_REASONS,
  type IExternalResaleOrder,
} from "@/models/ExternalResaleOrder"

const QR_VISIBLE_STATUSES = [
  "delivered",
  "claim_open",
  "payout_due",
  "payout_processing",
  "paid_out",
]

export async function serializeExternalOrder({
  order,
  listing,
  viewerId,
  includeQr,
  qrPayload,
}: {
  order: IExternalResaleOrder & {
    _id: {
      toString(): string
    }
  }
  listing: Pick<
    IExternalResaleListing,
    | "platform"
    | "platformName"
    | "event"
    | "ticketLabel"
  > | null
  viewerId: string
  includeQr: boolean
  qrPayload?: string | null
}) {
  const role =
    order.buyerId.toString() ===
    viewerId
      ? "buyer"
      : "seller"

  let qrSvg: string | null = null

  if (
    includeQr &&
    role === "buyer" &&
    order.deliveryMethod ===
    "bearer_qr" &&
    QR_VISIBLE_STATUSES.includes(
      order.status,
    ) &&
    qrPayload
  ) {
    qrSvg =
      await QRCode.toString(
        qrPayload,
        {
          type: "svg",
          width: 360,
          margin: 2,
          errorCorrectionLevel: "M",
        },
      )
  }

  return {
    id:
      order._id.toString(),
    role,
    requiresTransferEvidence: Boolean(order.eventEndsAt),
    transferReviewRequired: Boolean(order.transferReviewRequired),
    transferReviewStatus: order.transferReviewStatus ?? null,
    transferReviewNote: role === "seller" ? order.transferReviewNote ?? null : null,
    buyerNotifiedAt: order.buyerApprovedNoticeDeliveredAt?.toISOString() ?? null,
    canResubmitTransferProof: role === "seller" && Boolean(order.transferReviewRequired) &&
      ["transfer_sent", "delivered"].includes(order.status) && ["rejected", "sent_only"].includes(order.transferReviewStatus ?? "") &&
      (!order.claim || order.claim.state === "resolved_seller") && !order.refundStartedAt && !order.stripeDisputeBlocked,
    // Older apps don't know "payout_processing".
    status:
      order.status === "payout_processing"
        ? "payout_due"
        : order.status,
    deliveryMethod:
      order.deliveryMethod,
    platform:
      listing?.platform ?? null,
    platformName:
      listing?.platformName ?? null,
    event:
      listing
        ? {
          name:
            listing.event.name,
          venueName:
            listing.event.venueName,
          city:
            listing.event.city,
          startsAt:
            listing.event.startsAt.toISOString(),
          timeZone: listingTimeZone(listing.event),
        }
        : null,
    ticketLabel:
      listing?.ticketLabel ?? null,
    currency:
      order.currency,
    amount:
      role === "buyer"
        ? order.buyerTotal
        : order.sellerProceeds,
    transferDeadlineAt:
      order.transferDeadlineAt?.toISOString() ?? null,
    // The seller needs the buyer's email to send the transfer.
    transferRecipientEmail:
      role === "seller" &&
      order.status ===
      "awaiting_transfer"
        ? order.transferRecipientEmail
        : null,
    transferSentAt:
      order.transferSentAt?.toISOString() ?? null,
    buyerConfirmedAt:
      order.buyerConfirmedAt?.toISOString() ?? null,
    payoutEligibleAt:
      order.payoutEligibleAt.toISOString(),
    paidOutAt: order.paidOutAt?.toISOString() ?? null,
    payoutError: role === "seller" ? order.payoutError ?? null : null,
    payoutRetryAt: role === "seller" ? order.payoutRetryAt?.toISOString() ?? null : null,
    claim:
      order.claim
        ? {
          state:
            order.claim.state,
          reason:
            order.claim.reason,
          description:
            order.claim.description,
          sellerResponse:
            order.claim.sellerResponse,
          sellerResponseDeadlineAt:
            order.claim.sellerResponseDeadlineAt.toISOString(),
          decisionNote:
            order.claim.decisionNote,
          // "rules": opened because the buyer didn't confirm (new field).
          openedBy:
            order.claim.openedBy ?? "buyer",
        }
        : null,
    // Problems the buyer can report right now (the app shows only these),
    // including while an automatic review is open.
    claimReasons:
      role === "buyer"
        ? buyerClaimReasons(
          order,
          EXTERNAL_CLAIM_REASONS,
        )
        : [],
    // Whether the buyer can tap "I accepted the transfer" now (also during
    // an automatic review). New field: older apps go by status.
    canConfirmReceived:
      role === "buyer" &&
      canConfirmReceived(order),
    // The seller is paid only after the buyer confirms (or a review
    // decides). New field: false for older sales and QR tickets.
    awaitingBuyerConfirmation:
      order.status ===
      "transfer_sent" &&
      !order.transferReviewRequired &&
      Boolean(
        order.confirmationRequiredAt,
      ),
    qrSvg,
  }
}
