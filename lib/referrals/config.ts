// lib/referrals/config.ts
//
// TockMission settings. Every percentage, the order the deductions are taken
// in, the hold period and the withdrawal minimum live here, not in the code
// that uses them. Each earning stores a copy of the settings it was worked
// out with (see ReferralEarning.breakdown.config), so changing a value here
// only affects earnings recorded afterwards.
//
// Plain data and pure helpers only: no database, no Stripe, no "server-only",
// so the tests can load this file directly.

export type ReferralDeductionStep =
  | "processing_fee"
  | "tax"
  | "partner_share"

export interface TockMissionConfig {
  // Bump when any value below changes, so stored earnings show which
  // rules they were calculated with.
  version: number

  // Referral earning = this share of what is left after the deductions.
  referralRateBps: number

  // Dan / Data Menu revenue share (founder agreement), taken from the net
  // fee before the referral share.
  partnerShareRateBps: number

  // Deductions taken from the service fee, in this order. The partner share
  // is a percentage of whatever is left when its step is reached.
  deductionOrder: readonly ReferralDeductionStep[]

  // Who pays Stripe's processing fee on a ticket order. Today the promoter
  // does (it comes out of their payout), so it is not taken off the
  // referral base a second time. If TicketTock ever absorbs it, switch this
  // to "platform" and the actual Stripe fee is deducted.
  processingFeePaidBy: "promoter" | "platform"

  // Earnings stay "pending" until the event has ended plus this many days.
  holdDays: number

  // Smallest withdrawal, in US cents. Earnings are kept in USD (TicketTock's
  // Stripe balance settles in USD), so "US$20 or equivalent" is exact.
  minimumWithdrawalUsdCents: number

  // The currency TicketTock's Stripe balance settles in. Earnings and
  // payouts are in this currency.
  settlementCurrency: "USD"

  // Referral links: https://tickettock.app/r/<CODE>
  linkPath: string
  codePrefix: string

  // How long a referral link is remembered before sign-up.
  linkCookieDays: number
}

export const TOCKMISSION_CONFIG: TockMissionConfig = {
  version: 1,
  referralRateBps: 2000,
  partnerShareRateBps: 1500,
  deductionOrder: [
    "processing_fee",
    "tax",
    "partner_share",
  ],
  processingFeePaidBy: "promoter",
  holdDays: 7,
  minimumWithdrawalUsdCents: 2000,
  settlementCurrency: "USD",
  linkPath: "/r/",
  codePrefix: "TOCK-",
  linkCookieDays: 30,
}

export const REFERRAL_COOKIE_NAME =
  "tickettock_ref"

// TODO(IVA): Mexican IVA on TicketTock's service fee is not decided yet.
// This hook returns the tax to take off the service fee before the referral
// share is worked out, in the order's currency (minor units). It returns 0
// until the rule is agreed; do not guess a rate here. When it is decided,
// implement it here (and bump TOCKMISSION_CONFIG.version).
export function getServiceFeeTaxForReferral(order: {
  currency: string
  customerServiceFee: number
  taxTotal: number
}): number {
  void order
  return 0
}
