// lib/pricing/tockCreditRules.ts
//
// The pure rules for spending TockCredit, kept apart from the database so
// they can be tested (scripts/test-price-drop-guarantee.mjs). Chad's rules,
// approved by the lawyer (7 Dec 2026): credit only, no cash-out, each
// credit lasts 12 months from when it was earned, with a reminder 30 days
// before; any new ticket from any promoter in the same currency (not
// TockTrade); it can cover the whole order, ticket and service fee.

export const CREDIT_VALID_MONTHS = 12

export const CREDIT_REMINDER_DAYS = 30

// When a credit earned at `earnedAt` can no longer be spent.
export function creditExpiresAt(
  earnedAt: Date,
) {
  const expiresAt =
    new Date(earnedAt.getTime())

  expiresAt.setUTCMonth(
    expiresAt.getUTCMonth() +
      CREDIT_VALID_MONTHS,
  )

  return expiresAt
}

export interface SpendableCredit {
  creditId: string
  // Smallest currency unit, still available.
  remaining: number
  expiresAt: Date
}

export interface CreditAllocation {
  creditId: string
  amount: number
}

// Which credits pay `amount`: the ones that expire soonest first, so
// nothing is wasted. Never more than what is available.
export function allocateCredit(
  credits: SpendableCredit[],
  amount: number,
): CreditAllocation[] {
  let left =
    Math.max(0, Math.floor(amount))

  const allocations: CreditAllocation[] = []

  const ordered =
    [...credits]
      .filter((credit) => credit.remaining > 0)
      .sort(
        (a, b) =>
          a.expiresAt.getTime() -
            b.expiresAt.getTime() ||
          a.creditId.localeCompare(b.creditId),
      )

  for (const credit of ordered) {
    if (left <= 0) {
      break
    }

    const take =
      Math.min(credit.remaining, left)

    allocations.push({
      creditId: credit.creditId,
      amount: take,
    })

    left -= take
  }

  return allocations
}

// How much of a refund goes back as TockCredit instead of to the card:
// the credit's share of the order, so a refund never sends more to the
// card than the card paid. The refund that completes the order returns
// whatever credit is still out, so rounding never strands a peso.
export function creditShareOfRefund({
  orderTotal,
  creditApplied,
  creditAlreadyReturned,
  refundAmount,
  amountAlreadyRefunded,
}: {
  orderTotal: number
  creditApplied: number
  creditAlreadyReturned: number
  refundAmount: number
  amountAlreadyRefunded: number
}) {
  const creditLeft =
    Math.max(
      0,
      creditApplied - creditAlreadyReturned,
    )

  if (
    creditLeft === 0 ||
    refundAmount <= 0 ||
    orderTotal <= 0
  ) {
    return 0
  }

  if (
    amountAlreadyRefunded + refundAmount >=
    orderTotal
  ) {
    return Math.min(creditLeft, refundAmount)
  }

  return Math.min(
    creditLeft,
    refundAmount,
    Math.round(
      (refundAmount * creditApplied) /
        orderTotal,
    ),
  )
}

// Gives `amount` back to the credits a spend came from, in the order they
// were used, so each keeps its original expiry date.
export function returnToAllocations(
  allocations: {
    creditId: string
    amount: number
    returned: number
  }[],
  amount: number,
) {
  let left =
    Math.max(0, Math.floor(amount))

  const updated =
    allocations.map((allocation) => {
      const room =
        allocation.amount -
        allocation.returned

      const back =
        Math.min(Math.max(0, room), left)

      left -= back

      return {
        ...allocation,
        returned:
          allocation.returned + back,
      }
    })

  return {
    allocations: updated,
    returned:
      Math.max(0, Math.floor(amount)) - left,
  }
}

// The smallest card charge Stripe accepts, roughly US$0.50 or more, in the
// smallest unit of each currency (kept on the safe side for currencies that
// move against the dollar).
const MINIMUM_CARD_CHARGE: Record<string, number> = {
  CLP: 1000,
  USD: 50,
  EUR: 50,
  GBP: 50,
  BRL: 300,
  MXN: 1000,
  PEN: 300,
  ARS: 200000,
  COP: 400000,
}

export function minimumCardCharge(currency: string) {
  return MINIMUM_CARD_CHARGE[currency] ?? 0
}

// How much credit to put on an order: all of it if that pays the whole
// order, otherwise no more than leaves the card a charge Stripe accepts.
export function creditToApply({
  orderTotal,
  available,
  currency,
}: {
  orderTotal: number
  available: number
  currency: string
}) {
  const total =
    Math.max(0, Math.floor(orderTotal))

  const credit =
    Math.min(total, Math.max(0, Math.floor(available)))

  if (credit === total) {
    return credit
  }

  const cardLeft =
    total - credit

  const minimum =
    minimumCardCharge(currency)

  if (cardLeft >= minimum) {
    return credit
  }

  return Math.max(0, total - minimum)
}
