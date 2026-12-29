// lib/commerce/resellerPayoutRetry.ts
//
// Which TockTrade reseller payouts the hourly job picks up, and how a retry
// avoids paying a seller twice. Pure functions (no database or Stripe calls)
// so they can be tested on their own: npm run test:reseller-payouts
//
// A payout whose Stripe refund failed is retried at most
// RESELLER_PAYOUT_MAX_ATTEMPTS times, no sooner than
// RESELLER_PAYOUT_RETRY_DELAY_MS after the last failure. Before creating a
// refund, processResellerPayout looks for a refund Stripe already made for
// this payout (findRefundForResellerPayout), because the idempotency key
// only protects against duplicates for 24 hours.

export const RESELLER_PAYOUT_MAX_ATTEMPTS = 5

export const RESELLER_PAYOUT_RETRY_DELAY_MS =
  60 * 60 * 1000

export function buildDueResellerPayoutQuery(
  now: Date,
) {
  return {
    eligibleAt: {
      $lte: now,
    },

    $or: [
      {
        status: {
          $in: [
            "pending" as const,
            "eligible" as const,
          ],
        },
      },
      {
        status: "failed" as const,

        failedAt: {
          $lte: new Date(
            now.getTime() -
            RESELLER_PAYOUT_RETRY_DELAY_MS,
          ),
        },

        // Payouts saved before failureCount existed count as one failure.
        $or: [
          {
            failureCount: {
              $lt: RESELLER_PAYOUT_MAX_ATTEMPTS,
            },
          },
          {
            failureCount: {
              $exists: false,
            },
          },
        ],
      },
    ],
  }
}

export interface RefundLike {
  id: string
  status?: string | null
  metadata?: Record<string, string> | null
}

// A refund Stripe already created for this payout, if any. Failed and
// cancelled refunds don't count: they moved no money.
export function findRefundForResellerPayout<
  T extends RefundLike,
>(
  refunds: readonly T[],
  payoutId: string,
): T | null {
  return (
    refunds.find(
      (refund) =>
        refund.metadata?.refundType ===
          "reseller_payout" &&
        refund.metadata?.resellerPayoutId ===
          payoutId &&
        refund.status !== "failed" &&
        refund.status !== "canceled",
    ) ?? null
  )
}
