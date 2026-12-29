// lib/referrals/balance.ts
//
// TockMission balances, worked out from earnings alone. Pure, so it is
// covered by the tests. All amounts are USD cents.
//
// Each earning keeps four running numbers:
//   amount             what was earned on the order
//   reversedAmount     how much of it refunds/chargebacks/admin have taken back
//   paidAmount         how much of it has been paid out
//   clawbackRecovered  how much was taken back out of later payouts because
//                      it was reversed after being paid
//
// net        = amount − reversedAmount     (what the referrer is owed overall)
// settled    = paidAmount − clawbackRecovered
// unsettled  = net − settled               (positive: still to pay;
//                                           negative: paid but then reversed)
//
// Pending earnings (event not over + hold) can't be withdrawn. Released,
// not-held earnings add their "unsettled" to the withdrawable balance, so a
// reversal after payout is recovered from the next withdrawal and nobody is
// ever charged.

export type ReferralEarningStatus =
  | "pending"
  | "available"
  | "paid"
  | "reversed"

export interface EarningAmounts {
  amount: number
  reversedAmount: number
  paidAmount: number
  clawbackRecovered: number
  released: boolean
  heldByAdmin: boolean
}

export function getNet(earning: EarningAmounts) {
  return Math.max(0, earning.amount - earning.reversedAmount)
}

export function getSettled(earning: EarningAmounts) {
  return earning.paidAmount - earning.clawbackRecovered
}

export function getUnsettled(earning: EarningAmounts) {
  return getNet(earning) - getSettled(earning)
}

export function deriveEarningStatus(earning: EarningAmounts): ReferralEarningStatus {
  const net = getNet(earning)

  if (!earning.released) {
    return net === 0 ? "reversed" : "pending"
  }

  if (net === 0) {
    return "reversed"
  }

  return getUnsettled(earning) > 0 ? "available" : "paid"
}

export interface ReferralBalance {
  pending: number
  available: number
  paid: number
  onHold: number
  // Reversed after payout, not yet recovered from a later payout.
  owed: number
  withdrawable: number
}

export function summarizeBalance(
  earnings: EarningAmounts[],
  minimumWithdrawalUsdCents: number,
): ReferralBalance & { canWithdraw: boolean } {
  let pending = 0
  let unsettledTotal = 0
  let positive = 0
  let owed = 0
  let paid = 0
  let onHold = 0

  for (const earning of earnings) {
    paid += Math.max(0, getSettled(earning))

    if (!earning.released) {
      pending += getNet(earning)
      continue
    }

    const unsettled = getUnsettled(earning)

    if (earning.heldByAdmin) {
      onHold += Math.max(0, unsettled)
      continue
    }

    unsettledTotal += unsettled

    if (unsettled > 0) {
      positive += unsettled
    } else {
      owed += -unsettled
    }
  }

  const withdrawable = Math.max(0, unsettledTotal)

  return {
    pending,
    available: positive,
    paid,
    onHold,
    owed,
    withdrawable,
    canWithdraw: withdrawable >= minimumWithdrawalUsdCents,
  }
}

export interface WithdrawalAllocation {
  earningIndex: number
  paidIncrease: number
  clawbackIncrease: number
}

export class WithdrawalError extends Error {
  code: string

  constructor(code: string) {
    super(code)
    this.name = "WithdrawalError"
    this.code = code
  }
}

// Which earnings a withdrawal settles, and by how much. Throws
// "below_minimum" when the withdrawable balance is under the minimum.
export function planWithdrawal(
  earnings: EarningAmounts[],
  minimumWithdrawalUsdCents: number,
): { amount: number; clawbackRecovered: number; allocations: WithdrawalAllocation[] } {
  const allocations: WithdrawalAllocation[] = []
  let amount = 0
  let clawbackRecovered = 0

  earnings.forEach((earning, earningIndex) => {
    if (!earning.released || earning.heldByAdmin) {
      return
    }

    const unsettled = getUnsettled(earning)

    if (unsettled > 0) {
      allocations.push({ earningIndex, paidIncrease: unsettled, clawbackIncrease: 0 })
      amount += unsettled
    } else if (unsettled < 0) {
      allocations.push({ earningIndex, paidIncrease: 0, clawbackIncrease: -unsettled })
      amount += unsettled
      clawbackRecovered += -unsettled
    }
  })

  if (amount < minimumWithdrawalUsdCents) {
    throw new WithdrawalError("below_minimum")
  }

  return { amount, clawbackRecovered, allocations }
}
