// models/ExternalResaleOrder.ts

// One purchase of a ticket from another platform on the TicketTock Market.
// TicketTock holds the buyer's money until 5 days after the event; the
// seller is paid only if no claim succeeds.
//
// Status flow:
//   pending_payment -> (expired)
//   pending_payment -> awaiting_transfer -> transfer_sent -> delivered
//   pending_payment -> delivered                       (bearer QR)
//   any paid status -> claim_open -> (refunded | delivered)
//   delivered -> payout_due -> paid_out                    (old bank transfers, by hand)
//   delivered -> payout_due -> payout_processing -> paid_out (Stripe)
//   payout_due -> claim_open        ("Wrong date or event", until paid out)
//   transfer_sent -> claim_open     (buyer never confirmed: admin review,
//                                    24 hours after the event starts)
//
// A transfer is only paid out once the buyer confirmed it, or a claim was
// decided for the seller (lib/commerce/externalOrderRules.ts). Orders marked
// sent before that rule existed have no confirmationRequiredAt: see there.
//
// A listing whose start time was flagged (dateCheck) keeps its orders in
// "delivered" until an admin checks the date.
//   awaiting_transfer (deadline missed) -> refunded

import {
  Schema,
  model,
  models,
  type Model,
  type Types,
} from "mongoose"

export const EXTERNAL_ORDER_STATUSES = [
  "pending_payment",
  "expired",
  "awaiting_transfer",
  "transfer_sent",
  "delivered",
  "claim_open",
  "refunded",
  "payout_due",
  // Stripe transfer under way to the seller.
  "payout_processing",
  "paid_out",
] as const

export type ExternalOrderStatus =
  (typeof EXTERNAL_ORDER_STATUSES)[number]

export const EXTERNAL_CLAIM_REASONS = [
  "transfer_not_received",
  "turned_away",
  "ticket_invalid",
  // The ticket is for another date or event than the listing said. Can be
  // reported any time until the seller is paid.
  "wrong_event",
  "other",
] as const

export type ExternalClaimReason =
  (typeof EXTERNAL_CLAIM_REASONS)[number]

export const EXTERNAL_CLAIM_STATES = [
  "awaiting_seller",
  "needs_review",
  "resolved_buyer",
  "resolved_seller",
] as const

export type ExternalClaimState =
  (typeof EXTERNAL_CLAIM_STATES)[number]

export interface IExternalResaleOrder {
  listingId: Types.ObjectId
  sellerId: Types.ObjectId
  buyerId: Types.ObjectId

  deliveryMethod:
    | "platform_transfer"
    | "bearer_qr"

  eventStartsAt: Date
  // New MVP orders only; preserves the financial contract of old orders.
  eventEndsAt?: Date | null
  sellerTransferEvidence?: string | null
  buyerTransferEvidence?: string | null
  sellerEvidenceAt?: Date | null
  buyerEvidenceAt?: Date | null
  // Versioned contract: existing paid orders keep their original rules.
  transferReviewRequired?: boolean
  transferReviewStatus?: "pending" | "sent_only" | "rejected" | "approved" | null
  transferReviewNote?: string | null
  transferReviewedAt?: Date | null
  transferReviewedBy?: Types.ObjectId | null
  transferReviewHistory?: { status: string; note: string; reviewedAt: Date; reviewedBy: Types.ObjectId; evidenceAt: Date }[]
  sellerPaidNoticeAt?: Date | null
  sellerPaidNoticeAttemptAt?: Date | null
  sellerDeadlineNoticeAt?: Date | null
  sellerDeadlineNoticeAttemptAt?: Date | null
  buyerApprovedNoticeAt?: Date | null
  buyerApprovedNoticeEmailId?: string | null
  buyerApprovedNoticeDeliveredAt?: Date | null
  buyerApprovedNoticeDeliveryStatus?: string | null
  buyerApprovedNoticeCheckedAt?: Date | null
  buyerApprovedNoticeAttemptAt?: Date | null
  // An admin decided for the seller although the notice was not delivered.
  buyerNoticeWaivedAt?: Date | null
  buyerEventNoticeAt?: Date | null
  buyerEventNoticeAttemptAt?: Date | null
  buyerFinalNoticeAt?: Date | null
  buyerFinalNoticeAttemptAt?: Date | null

  // The start time the buyer confirmed at checkout ("This ticket is for
  // Sat 20 Dec, 21:00. Does that match?"). Null on older orders.
  buyerConfirmedEventStartsAt: Date | null

  currency: string
  listingPrice: number
  buyerFee: number
  buyerTotal: number
  sellerFee: number
  sellerProceeds: number

  status: ExternalOrderStatus

  reservedUntil: Date

  stripeCheckoutSessionId: string | null
  stripePaymentIntentId: string | null
  stripeRefundId: string | null
  stripeRefundStatus?: string | null
  refundReason?: string | null
  stripeDisputeId?: string | null
  stripeDisputeStatus?: string | null
  stripeDisputeBlocked?: boolean

  paidAt: Date | null

  // Transfers: the seller must send before this, or the buyer is refunded.
  transferDeadlineAt: Date | null
  transferRecipientEmail: string | null
  transferSentAt: Date | null
  buyerConfirmedAt: Date | null

  // Set when the seller taps "sent" (from the refund fix on): the buyer must
  // then confirm, or the order goes to admin review instead of being paid.
  // Null on orders marked sent before the fix, and on QR orders.
  confirmationRequiredAt: Date | null
  // Reminders to the buyer to confirm or report a problem: recorded before
  // sending, so a rerun never sends the same one twice.
  sentReminderAt: Date | null
  eventReminderAt: Date | null

  // Bearer QR: when the code was released and first shown to the buyer.
  qrReleasedAt: Date | null
  qrFirstViewedAt: Date | null

  // Reports decided before the seller sent the ticket, replaced by a new one.
  earlierClaims?: NonNullable<IExternalResaleOrder["claim"]>[]
  claim: {
    state: ExternalClaimState
    reason: ExternalClaimReason
    description: string
    openedAt: Date
    sellerResponse: string | null
    sellerRespondedAt: Date | null
    sellerResponseDeadlineAt: Date
    aiSummary: string | null
    aiRecommendation:
      | "refund_buyer"
      | "pay_seller"
      | null
    decidedAt: Date | null
    decidedBy:
      | "rules"
      | "admin"
      | null
    decisionNote: string | null
    // "rules": opened automatically because the buyer never confirmed the
    // transfer. Missing on older claims, which buyers opened.
    openedBy?:
      | "buyer"
      | "rules"
      | null
  } | null

  payoutEligibleAt: Date
  paidOutAt: Date | null
  // Paid by hand (bank transfer): the admin who marked it paid and the
  // transfer reference they typed, if any.
  manualPaidBy: Types.ObjectId | null
  manualReference: string | null
  // Paid through Stripe (lib/commerce/payExternalResaleSellers.ts).
  stripeTransferId?: string | null
  payoutStartedAt?: Date | null
  payoutRetryAt?: Date | null
  payoutAttempts?: number
  payoutError?: string | null
  refundedAt: Date | null
  // Set before asking Stripe for the refund: from then on the order can't be
  // paid out, even if the refund call has to be retried.
  refundStartedAt: Date | null

  createdAt: Date
  updatedAt: Date
}

const ClaimSchema =
  new Schema(
    {
      state: {
        type: String,
        enum: EXTERNAL_CLAIM_STATES,
        required: true,
      },
      reason: {
        type: String,
        enum: EXTERNAL_CLAIM_REASONS,
        required: true,
      },
      description: {
        type: String,
        required: true,
        maxlength: 2000,
      },
      openedAt: {
        type: Date,
        required: true,
      },
      sellerResponse: {
        type: String,
        maxlength: 2000,
        default: null,
      },
      sellerRespondedAt: {
        type: Date,
        default: null,
      },
      sellerResponseDeadlineAt: {
        type: Date,
        required: true,
      },
      aiSummary: {
        type: String,
        maxlength: 4000,
        default: null,
      },
      aiRecommendation: {
        type: String,
        enum: [
          "refund_buyer",
          "pay_seller",
          null,
        ],
        default: null,
      },
      decidedAt: {
        type: Date,
        default: null,
      },
      decidedBy: {
        type: String,
        enum: [
          "rules",
          "admin",
          null,
        ],
        default: null,
      },
      decisionNote: {
        type: String,
        maxlength: 1000,
        default: null,
      },
      openedBy: {
        type: String,
        enum: [
          "buyer",
          "rules",
          null,
        ],
        default: null,
      },
    },
    {
      _id: false,
    },
  )

const ExternalResaleOrderSchema =
  new Schema<IExternalResaleOrder>(
    {
      listingId: {
        type: Schema.Types.ObjectId,
        ref: "ExternalResaleListing",
        required: true,
        index: true,
      },
      sellerId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },
      buyerId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },
      deliveryMethod: {
        type: String,
        enum: [
          "platform_transfer",
          "bearer_qr",
        ],
        required: true,
      },
      eventStartsAt: {
        type: Date,
        required: true,
      },
      eventEndsAt: { type: Date, default: null },
      sellerTransferEvidence: { type: String, default: null, select: false },
      buyerTransferEvidence: { type: String, default: null, select: false },
      sellerEvidenceAt: { type: Date, default: null },
      buyerEvidenceAt: { type: Date, default: null },
      transferReviewRequired: { type: Boolean, default: false },
      transferReviewStatus: { type: String, enum: ["pending", "sent_only", "rejected", "approved", null], default: null },
      transferReviewNote: { type: String, default: null },
      transferReviewedAt: { type: Date, default: null },
      transferReviewedBy: { type: Schema.Types.ObjectId, default: null },
      transferReviewHistory: { type: [new Schema({
        status: String, note: String, reviewedAt: Date, reviewedBy: Schema.Types.ObjectId, evidenceAt: Date,
      }, { _id: false })], default: [] },
      sellerPaidNoticeAt: { type: Date, default: null },
      sellerPaidNoticeAttemptAt: { type: Date, default: null },
      sellerDeadlineNoticeAt: { type: Date, default: null },
      sellerDeadlineNoticeAttemptAt: { type: Date, default: null },
      buyerApprovedNoticeAt: { type: Date, default: null },
      buyerApprovedNoticeEmailId: { type: String, default: null },
      buyerApprovedNoticeDeliveredAt: { type: Date, default: null },
      buyerApprovedNoticeDeliveryStatus: { type: String, default: null },
      buyerApprovedNoticeCheckedAt: { type: Date, default: null },
      buyerApprovedNoticeAttemptAt: { type: Date, default: null },
      buyerNoticeWaivedAt: { type: Date, default: null },
      buyerEventNoticeAt: { type: Date, default: null },
      buyerEventNoticeAttemptAt: { type: Date, default: null },
      buyerFinalNoticeAt: { type: Date, default: null },
      buyerFinalNoticeAttemptAt: { type: Date, default: null },
      buyerConfirmedEventStartsAt: {
        type: Date,
        default: null,
      },
      currency: {
        type: String,
        required: true,
      },
      listingPrice: {
        type: Number,
        required: true,
      },
      buyerFee: {
        type: Number,
        required: true,
      },
      buyerTotal: {
        type: Number,
        required: true,
      },
      sellerFee: {
        type: Number,
        required: true,
      },
      sellerProceeds: {
        type: Number,
        required: true,
      },
      status: {
        type: String,
        enum: EXTERNAL_ORDER_STATUSES,
        required: true,
        default: "pending_payment",
        index: true,
      },
      reservedUntil: {
        type: Date,
        required: true,
      },
      stripeCheckoutSessionId: {
        type: String,
        default: null,
        index: true,
      },
      stripePaymentIntentId: {
        type: String,
        default: null,
      },
      stripeRefundId: {
        type: String,
        default: null,
      },
      stripeRefundStatus: { type: String, default: null },
      refundReason: { type: String, default: null },
      stripeDisputeId: { type: String, default: null },
      stripeDisputeStatus: { type: String, default: null },
      stripeDisputeBlocked: { type: Boolean, default: false },
      paidAt: {
        type: Date,
        default: null,
      },
      transferDeadlineAt: {
        type: Date,
        default: null,
      },
      transferRecipientEmail: {
        type: String,
        default: null,
      },
      transferSentAt: {
        type: Date,
        default: null,
      },
      buyerConfirmedAt: {
        type: Date,
        default: null,
      },
      confirmationRequiredAt: {
        type: Date,
        default: null,
      },
      sentReminderAt: {
        type: Date,
        default: null,
      },
      eventReminderAt: {
        type: Date,
        default: null,
      },
      qrReleasedAt: {
        type: Date,
        default: null,
      },
      qrFirstViewedAt: {
        type: Date,
        default: null,
      },
      claim: {
        type: ClaimSchema,
        default: null,
      },
      earlierClaims: {
        type: [ClaimSchema],
        default: undefined,
      },
      payoutEligibleAt: {
        type: Date,
        required: true,
        index: true,
      },
      paidOutAt: {
        type: Date,
        default: null,
      },
      manualPaidBy: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },
      manualReference: {
        type: String,
        trim: true,
        default: null,
      },
      stripeTransferId: { type: String, default: null },
      payoutStartedAt: { type: Date, default: null },
      payoutRetryAt: { type: Date, default: null },
      payoutAttempts: { type: Number, default: 0 },
      payoutError: { type: String, default: null },
      refundedAt: {
        type: Date,
        default: null,
      },
      refundStartedAt: {
        type: Date,
        default: null,
      },
    },
    {
      timestamps: true,
    },
  )

const ExternalResaleOrder =
  (models.ExternalResaleOrder as Model<IExternalResaleOrder>) ||
  model<IExternalResaleOrder>(
    "ExternalResaleOrder",
    ExternalResaleOrderSchema,
  )

export default ExternalResaleOrder
