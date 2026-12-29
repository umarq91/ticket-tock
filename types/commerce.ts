// types/commerce.ts

export const COMMERCE_CURRENCIES = [
  // Closed: only on old orders, so their amounts still read correctly.
  "CLP",
  "USD",
  "EUR",
  "GBP",
  // Latin American markets paid through Stripe Global Payouts. Ticket
  // sales in these only open per country once its payouts are switched on
  // (see lib/commerce/payoutCurrencies.ts).
  "BRL",
  "MXN",
  "PEN",
  "ARS",
  "COP",
] as const

export type CommerceCurrency =
  (typeof COMMERCE_CURRENCIES)[number]

// Currencies new tickets can be sold in.
export const OPEN_CURRENCIES =
  COMMERCE_CURRENCIES.filter(
    (currency) =>
      currency !== "CLP",
  )

export const RESERVATION_STATUSES = [
  "active",
  "converted",
  "expired",
  "released",
  "cancelled",
] as const

export type ReservationStatus =
  (typeof RESERVATION_STATUSES)[number]

export const ORDER_STATUSES = [
  "pending",
  "checkout_created",
  "processing",
  "paid",
  "payment_failed",
  "expired",
  "cancelled",
  "partially_refunded",
  "refunded",
  "disputed",
] as const

export type OrderStatus =
  (typeof ORDER_STATUSES)[number]

export const PAYMENT_STATUSES = [
  "pending",
  "requires_action",
  "processing",
  "succeeded",
  "failed",
  "partially_refunded",
  "refunded",
  "disputed",
  "cancelled",
] as const

export type PaymentStatus =
  (typeof PAYMENT_STATUSES)[number]

export const TICKET_STATUSES = [
  "active",
  "listed_for_resale",
  "used",
  "refund_requested",
  "refund_pending",
  "refunded",
  "cancelled",
  "disputed",
  "resold",
  "void",
] as const

export type TicketStatus =
  (typeof TICKET_STATUSES)[number]

export const RESALE_LISTING_STATUSES = [
  "active",
  "reserved",
  "sold",
  "cancelled",
  "expired",
] as const

export type ResaleListingStatus =
  (typeof RESALE_LISTING_STATUSES)[number]

export const RESALE_ORDER_STATUSES = [
  "pending",
  "checkout_created",
  "processing",
  "paid",
  "payment_failed",
  "expired",
  "cancelled",
  "partially_refunded",
  "refunded",
  "disputed",
] as const

export type ResaleOrderStatus =
  (typeof RESALE_ORDER_STATUSES)[number]

export const RESELLER_PAYOUT_STATUSES = [
  "pending",
  "eligible",
  "processing",
  "succeeded",
  "failed",
  "cancelled",
  "recovery_required",
] as const

export type ResellerPayoutStatus =
  (typeof RESELLER_PAYOUT_STATUSES)[number]

export const LEDGER_ENTRY_TYPES = [
  "ticket_sale",
  "platform_commission",
  "processing_fee",
  "tax",
  "refund",
  "commission_refund",
  "fee_refund",
  "dispute",
  "dispute_fee",
  "dispute_won",
  "transfer",
  "transfer_reversal",
  "balance_repayment",
  "manual_adjustment",
  "service_fee_refund",
] as const

export type LedgerEntryType =
  (typeof LEDGER_ENTRY_TYPES)[number]

export const LEDGER_ENTRY_STATUSES = [
  "pending",
  "available",
  "held",
  "settled",
  "reversed",
] as const

export type LedgerEntryStatus =
  (typeof LEDGER_ENTRY_STATUSES)[number]

export const SETTLEMENT_STATUSES = [
  "draft",
  "pending",
  "processing",
  // Closed bank-transfer payouts: only on old settlements.
  "awaiting_manual",
  "transferred",
  "failed",
  "partially_reversed",
  "reversed",
  "cancelled",
] as const

export type SettlementStatus =
  (typeof SETTLEMENT_STATUSES)[number]

export const REFUND_STATUSES = [
  "requested",
  "approved",
  "rejected",
  "processing",
  "pending",
  "requires_action",
  "succeeded",
  "failed",
  "cancelled",
] as const

export type RefundStatus =
  (typeof REFUND_STATUSES)[number]


export const DISPUTE_STATUSES = [
  "warning_needs_response",
  "warning_under_review",
  "warning_closed",
  "needs_response",
  "under_review",
  "won",
  "lost",
  "prevented",
] as const

export type DisputeStatus =
  (typeof DISPUTE_STATUSES)[number]