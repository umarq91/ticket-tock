// Notifications about resale orders, listings and support tickets. The text
// of each is in messages/ui/noticesResale.<locale>.json under the same name.
import type { NotificationTypeInfo } from "./index"

export const RESALE_NOTIFICATION_TYPES = {
  // Buyer
  buyerPaid: { tone: "success", icon: "ticket" },
  buyerQrReady: { tone: "success", icon: "ticket" },
  buyerTransferSent: { tone: "action", icon: "transfer" },
  buyerTransferApproved: { tone: "action", icon: "transfer" },
  buyerConfirmReminder: { tone: "action", icon: "clock" },
  buyerOnHold: { tone: "warning", icon: "shield" },
  buyerClaimInReview: { tone: "info", icon: "shield" },
  buyerClaimDeclined: { tone: "danger", icon: "shield" },
  buyerRefundStarted: { tone: "info", icon: "refund" },
  buyerRefunded: { tone: "success", icon: "refund" },
  // Seller
  sellerListingApproved: { tone: "success", icon: "listing" },
  sellerListingRejected: { tone: "danger", icon: "listing" },
  sellerListingRemoved: { tone: "danger", icon: "listing" },
  sellerSold: { tone: "action", icon: "transfer" },
  sellerSoldQr: { tone: "success", icon: "ticket" },
  sellerTransferReminder: { tone: "action", icon: "clock" },
  sellerProofRejected: { tone: "action", icon: "transfer" },
  sellerProofSentOnly: { tone: "action", icon: "transfer" },
  sellerProofApproved: { tone: "success", icon: "transfer" },
  sellerBuyerConfirmed: { tone: "success", icon: "ticket" },
  sellerClaimReply: { tone: "action", icon: "shield" },
  sellerOnHold: { tone: "warning", icon: "shield" },
  sellerClaimWon: { tone: "success", icon: "shield" },
  sellerClaimLost: { tone: "danger", icon: "shield" },
  sellerSaleCancelled: { tone: "danger", icon: "refund" },
  sellerDispute: { tone: "warning", icon: "shield" },
  sellerPaidOut: { tone: "success", icon: "money" },
  sellerPayoutBlocked: { tone: "action", icon: "money" },
  // Admin
  adminListingReview: { tone: "action", icon: "listing" },
  adminProofReview: { tone: "action", icon: "transfer" },
  adminClaimReview: { tone: "action", icon: "shield" },
  adminRefundFailed: { tone: "action", icon: "refund" },
  adminDispute: { tone: "action", icon: "shield" },
  adminPayoutFailed: { tone: "action", icon: "money" },
  adminNoticeFailed: { tone: "action", icon: "support" },
  // Support
  staffTicketWaiting: { tone: "action", icon: "support" },
  supportReplied: { tone: "info", icon: "support" },
  supportResolved: { tone: "success", icon: "support" },
} as const satisfies Record<string, NotificationTypeInfo>
