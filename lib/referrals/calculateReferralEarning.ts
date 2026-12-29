// lib/referrals/calculateReferralEarning.ts
//
// Works out one TockMission earning from a paid ticket order. Pure: no
// database or Stripe calls, so it is fully covered by the tests.
//
//   service fee (11%, paid by the buyer)
//   − payment processing  (only when TicketTock pays it; today the promoter does)
//   − taxes on the service fee  (TODO(IVA): 0 until decided)
//   = net fee
//   − partner share (15%)
//   = base
//   × referral rate (20%)
//   = earning
//
// The steps run in TOCKMISSION_CONFIG.deductionOrder. Everything is worked
// out in the settlement currency (USD cents): the order's amounts are
// converted with the rate Stripe actually used for this charge (balance
// transaction amount ÷ charge amount), so the earning matches the money
// TicketTock really received.

import {
  getServiceFeeTaxForReferral,
  type ReferralDeductionStep,
  type TockMissionConfig,
} from "./config"

export interface ReferralOrderInput {
  currency: string
  // Amount charged to the buyer, order currency, minor units.
  total: number
  customerServiceFee: number
  taxTotal: number
}

export interface ReferralPaymentInput {
  // What Stripe charged, in the order currency (minor units).
  amountCaptured: number
  // Stripe balance transaction fee and net, settlement currency (USD cents).
  stripeFee: number
  stripeNet: number
}

export interface ReferralEarningBreakdown {
  orderCurrency: string
  settlementCurrency: string

  // Order currency, minor units.
  gross: number
  serviceFee: number

  // Settlement currency (USD cents) from here on.
  grossSettlement: number
  serviceFeeSettlement: number
  processingFeeActual: number
  processingFeeDeducted: number
  processingFeePaidBy: "promoter" | "platform"
  tax: number
  netFee: number
  partnerShare: number
  partnerShareRateBps: number
  base: number
  rateBps: number
  amount: number

  // Settlement minor units per order minor unit, as Stripe applied it.
  conversionRate: number
  deductionOrder: ReferralDeductionStep[]
  configVersion: number
}

export class ReferralCalculationError extends Error {
  constructor(code: string) {
    super(code)
    this.name = "ReferralCalculationError"
  }
}

function assertWholeAmount(value: number, name: string) {
  if (!Number.isInteger(value) || value < 0) {
    throw new ReferralCalculationError(`invalid_${name}`)
  }
}

function applyRateBps(amount: number, rateBps: number) {
  return Math.floor((amount * rateBps) / 10000)
}

export function calculateReferralEarning({
  order,
  payment,
  config,
}: {
  order: ReferralOrderInput
  payment: ReferralPaymentInput
  config: TockMissionConfig
}): ReferralEarningBreakdown {
  assertWholeAmount(order.total, "order_total")
  assertWholeAmount(order.customerServiceFee, "service_fee")
  assertWholeAmount(order.taxTotal, "tax_total")
  assertWholeAmount(payment.amountCaptured, "amount_captured")
  assertWholeAmount(payment.stripeFee, "stripe_fee")

  if (!Number.isInteger(payment.stripeNet)) {
    throw new ReferralCalculationError("invalid_stripe_net")
  }

  if (payment.amountCaptured === 0) {
    throw new ReferralCalculationError("nothing_captured")
  }

  const grossSettlement = payment.stripeNet + payment.stripeFee

  if (grossSettlement <= 0) {
    throw new ReferralCalculationError("invalid_settlement_amount")
  }

  // Stripe's own conversion for this charge (1 when no conversion).
  const toSettlement = (orderAmount: number) =>
    Math.floor((orderAmount * grossSettlement) / payment.amountCaptured)

  const serviceFeeSettlement = toSettlement(order.customerServiceFee)

  const tax = toSettlement(
    Math.max(0, Math.round(getServiceFeeTaxForReferral(order))),
  )

  const processingFeeDeducted =
    config.processingFeePaidBy === "platform" ? payment.stripeFee : 0

  let running = serviceFeeSettlement
  let netFee: number | null = null
  let partnerShare = 0

  for (const step of config.deductionOrder) {
    if (step === "processing_fee") {
      running -= processingFeeDeducted
    } else if (step === "tax") {
      running -= tax
    } else if (step === "partner_share") {
      // The partner share is taken from the net fee: what's left of the
      // service fee once processing and tax are gone.
      running = Math.max(0, running)
      netFee = running
      partnerShare = applyRateBps(running, config.partnerShareRateBps)
      running -= partnerShare
    }
  }

  running = Math.max(0, running)

  if (netFee === null) {
    netFee = running
  }

  const base = running
  const amount = applyRateBps(base, config.referralRateBps)

  return {
    orderCurrency: order.currency,
    settlementCurrency: config.settlementCurrency,
    gross: order.total,
    serviceFee: order.customerServiceFee,
    grossSettlement,
    serviceFeeSettlement,
    processingFeeActual: payment.stripeFee,
    processingFeeDeducted,
    processingFeePaidBy: config.processingFeePaidBy,
    tax,
    netFee,
    partnerShare,
    partnerShareRateBps: config.partnerShareRateBps,
    base,
    rateBps: config.referralRateBps,
    amount,
    conversionRate: grossSettlement / payment.amountCaptured,
    deductionOrder: [...config.deductionOrder],
    configVersion: config.version,
  }
}

// Share of an order that has been refunded, 0..1. Refunds return ticket
// value (subtotal + tax); a cancellation can also return the service fee,
// which can push the refunded amount past that, so it is capped at 1.
export function getRefundedFraction(order: {
  subtotal: number
  taxTotal: number
  refundedAmount: number
  status: string
}) {
  if (order.status === "refunded") {
    return 1
  }

  const refundable = order.subtotal + order.taxTotal

  if (refundable <= 0 || order.refundedAmount <= 0) {
    return 0
  }

  return Math.min(1, order.refundedAmount / refundable)
}

// How much of an earning should be reversed given the order's state now.
// An open chargeback reverses all of it; winning the dispute brings it back
// (down to whatever refunds still apply).
export function getTargetReversedAmount({
  amount,
  order,
  manuallyReversed,
}: {
  amount: number
  order: {
    subtotal: number
    taxTotal: number
    refundedAmount: number
    disputedAmount: number
    status: string
  }
  manuallyReversed: boolean
}) {
  if (manuallyReversed || order.disputedAmount > 0 || order.status === "disputed") {
    return amount
  }

  return Math.min(amount, Math.ceil(amount * getRefundedFraction(order)))
}
