import {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import LedgerEntry from "@/models/LedgerEntry"
import type {
  CommerceCurrency,
} from "@/types/commerce"

interface GetPromoterFinancialBalancesParams {
  promoterId: string
  currency?:
  CommerceCurrency
}

interface BalanceAggregation {
  _id:
  CommerceCurrency
  pendingBalance: number
  availableBalance: number
  heldBalance: number
  recoveryEntryBalance: number
}

export interface PromoterFinancialBalance {
  currency:
  CommerceCurrency
  pendingBalance: number
  availableBalance: number
  heldBalance: number
  recoveryBalance: number
  earlyPayoutMaximum: number
}

export async function getPromoterFinancialBalances({
  promoterId,
  currency,
}: GetPromoterFinancialBalancesParams) {
  if (
    !Types.ObjectId.isValid(
      promoterId,
    )
  ) {
    throw new Error(
      "invalid_promoter_id",
    )
  }

  await dbConnect()

  const match: {
    promoterId:
    Types.ObjectId
    currency?:
    CommerceCurrency
  } = {
    promoterId:
      new Types.ObjectId(
        promoterId,
      ),
  }

  if (currency) {
    match.currency =
      currency
  }

  const results =
    await LedgerEntry.aggregate<BalanceAggregation>([
      {
        $match:
          match,
      },
      {
        $group: {
          _id:
            "$currency",

          pendingBalance: {
            $sum: {
              $cond: [
                {
                  $eq: [
                    "$status",
                    "pending",
                  ],
                },
                "$amount",
                0,
              ],
            },
          },

          availableBalance: {
            $sum: {
              $cond: [
                {
                  $eq: [
                    "$status",
                    "available",
                  ],
                },
                "$amount",
                0,
              ],
            },
          },

          heldBalance: {
            $sum: {
              $cond: [
                {
                  $eq: [
                    "$status",
                    "held",
                  ],
                },
                "$amount",
                0,
              ],
            },
          },

          recoveryEntryBalance: {
            $sum: {
              $cond: [
                {
                  $and: [
                    {
                      $eq: [
                        "$status",
                        "available",
                      ],
                    },
                    {
                      $eq: [
                        "$metadata.requiresRecovery",
                        true,
                      ],
                    },
                  ],
                },
                "$amount",
                0,
              ],
            },
          },
        },
      },
    ])

  return results.map(
    (
      result,
    ): PromoterFinancialBalance => {
      const recoveryBalance =
        Math.max(
          0,
          Math.min(
            -result.recoveryEntryBalance,
            -result.availableBalance,
          ),
        )

      const pendingNet =
        Math.max(
          0,
          result.pendingBalance +
          Math.min(
            0,
            result.availableBalance,
          ),
        )

      return {
        currency:
          result._id,

        pendingBalance:
          result.pendingBalance,

        availableBalance:
          result.availableBalance,

        heldBalance:
          result.heldBalance,

        recoveryBalance,

        earlyPayoutMaximum:
          pendingNet,
      }
    },
  )
}

export async function getPromoterFinancialBalance({
  promoterId,
  currency,
}: Required<GetPromoterFinancialBalancesParams>) {
  const balances =
    await getPromoterFinancialBalances({
      promoterId,
      currency,
    })

  return (
    balances[0] ?? {
      currency,
      pendingBalance: 0,
      availableBalance: 0,
      heldBalance: 0,
      recoveryBalance: 0,
      earlyPayoutMaximum: 0,
    }
  )
}