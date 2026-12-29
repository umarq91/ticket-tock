// Notifications outside resale: TicketTock events and tickets, producer
// money, teams, TockCredit, TockMission and account security. The text of
// each is in messages/ui/noticesPlatform.<locale>.json under the same name.
import type { NotificationTypeInfo } from "./index"

export const PLATFORM_NOTIFICATION_TYPES = {
  // Account security
  accountPasswordChanged: { tone: "warning", icon: "account" },
  accountSignedOutEverywhere: { tone: "warning", icon: "account" },
  // Ticket buyers
  orderPaid: { tone: "success", icon: "ticket" },
  refundRejected: { tone: "danger", icon: "refund" },
  refundSucceeded: { tone: "success", icon: "refund" },
  refundDelayed: { tone: "warning", icon: "refund" },
  eventCancelled: { tone: "danger", icon: "event" },
  eventRescheduled: { tone: "warning", icon: "event" },
  // Resale of TicketTock tickets
  resaleBought: { tone: "success", icon: "ticket" },
  resaleRefunded: { tone: "info", icon: "refund" },
  resaleSold: { tone: "success", icon: "ticket" },
  resaleSaleCancelled: { tone: "danger", icon: "refund" },
  resalePaidOut: { tone: "success", icon: "money" },
  // Producers
  promoterApproved: { tone: "success", icon: "account" },
  promoterRejected: { tone: "danger", icon: "account" },
  eventPublished: { tone: "success", icon: "event" },
  eventRejected: { tone: "action", icon: "event" },
  eventCancellationDeclined: { tone: "warning", icon: "event" },
  eventCancelledPromoter: { tone: "danger", icon: "event" },
  eventRescheduledPromoter: { tone: "info", icon: "event" },
  ticketsSold: { tone: "success", icon: "ticket" },
  promoterRefundOwed: { tone: "warning", icon: "refund" },
  promoterDisputeOpened: { tone: "warning", icon: "shield" },
  promoterDisputeWon: { tone: "success", icon: "shield" },
  promoterDisputeLost: { tone: "danger", icon: "shield" },
  earlyPayoutRejected: { tone: "danger", icon: "money" },
  earlyPayoutCancelled: { tone: "warning", icon: "money" },
  settlementPaid: { tone: "success", icon: "money" },
  settlementAccountProblem: { tone: "action", icon: "money" },
  balanceCredited: { tone: "success", icon: "money" },
  balanceDebited: { tone: "warning", icon: "money" },
  repaymentPaid: { tone: "success", icon: "money" },
  repaymentFailed: { tone: "danger", icon: "money" },
  // Teams
  teamInvited: { tone: "action", icon: "team" },
  teamJoined: { tone: "success", icon: "team" },
  teamRemoved: { tone: "info", icon: "team" },
  // TockCredit
  tockCreditEarned: { tone: "success", icon: "gift" },
  tockCreditExpiring: { tone: "warning", icon: "clock" },
  // TockMission
  referralJoined: { tone: "success", icon: "gift" },
  referralAvailable: { tone: "success", icon: "gift" },
  referralHeld: { tone: "warning", icon: "gift" },
  referralReversed: { tone: "warning", icon: "gift" },
  referralPaid: { tone: "success", icon: "money" },
  referralPayoutFailed: { tone: "danger", icon: "money" },
  // Admins
  adminEventReview: { tone: "action", icon: "event" },
  adminEventCancellation: { tone: "action", icon: "event" },
  adminPromoterReview: { tone: "action", icon: "account" },
  adminTicketRefundReview: { tone: "action", icon: "refund" },
  adminTicketRefundFailed: { tone: "action", icon: "refund" },
  adminTicketDispute: { tone: "action", icon: "shield" },
  adminEarlyPayoutReview: { tone: "action", icon: "money" },
  adminEarlyPayoutStuck: { tone: "action", icon: "money" },
  adminSettlementFailed: { tone: "action", icon: "money" },
  adminResalePayoutFailed: { tone: "action", icon: "money" },
} as const satisfies Record<string, NotificationTypeInfo>
