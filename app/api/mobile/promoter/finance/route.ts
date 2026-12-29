import {
  Types,
} from "mongoose"

import {
  NextResponse,
} from "next/server"

import {
  getPlatformFeeDefaults,
} from "@/lib/commerce/getPlatformFeeDefaults"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import EarlyPayoutRequest from "@/models/EarlyPayoutRequest"
import LedgerEntry from "@/models/LedgerEntry"
import Settlement from "@/models/Settlement"
import User from "@/models/User"

export const runtime =
  "nodejs"

interface LedgerSummaryResult {
  _id: string

  grossSales: number
  platformCommission: number
  processingFees: number
  netEarnings: number

  pendingBalance: number
  availableBalance: number
  settlementBalance: number

  refundTotal: number
  disputeTotal: number
  recoveryBalance: number
}

interface SettlementSummaryResult {
  _id: string
  transferredTotal: number
}

function jsonResponse(
  body: unknown,
  status = 200,
) {
  return NextResponse.json(
    body,
    {
      status,

      headers:
        mobileCorsHeaders,
    },
  )
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function GET(
  request: Request,
) {
  const mobileUser =
    await requireMobileUser(
      request,
    )

  if (!mobileUser) {
    return jsonResponse(
      {
        success: false,

        error:
          "authentication_required",
      },
      401,
    )
  }

  if (
    mobileUser.role !==
      "promoter" &&
    mobileUser.role !==
      "admin"
  ) {
    return jsonResponse(
      {
        success: false,

        error:
          "access_denied",
      },
      403,
    )
  }

  if (
    !Types.ObjectId.isValid(
      mobileUser.id,
    )
  ) {
    return jsonResponse(
      {
        success: false,

        error:
          "invalid_user_id",
      },
      400,
    )
  }

  try {
    await dbConnect()

    const promoterId =
      new Types.ObjectId(
        mobileUser.id,
      )

    const [
      promoterAccount,
      feeDefaults,
    ] = await Promise.all([
      User.findById(
        promoterId,
      )
        .select(
          "platformCommissionRateBps",
        )
        .lean(),

      getPlatformFeeDefaults(),
    ])

    const currentCommissionRateBps =
      promoterAccount
        ?.platformCommissionRateBps ??
      feeDefaults
        .platformCommissionRateBps

    const [
      ledgerSummaries,
      settlementSummaries,
      recentEntries,
      recentSettlements,
    ] = await Promise.all([
      LedgerEntry.aggregate<
        LedgerSummaryResult
      >([
        {
          $match: {
            promoterId,
          },
        },

        {
          $group: {
            _id:
              "$currency",

            grossSales: {
              $sum: {
                $cond: [
                  {
                    $eq: [
                      "$type",
                      "ticket_sale",
                    ],
                  },

                  "$amount",

                  0,
                ],
              },
            },

            platformCommission: {
              $sum: {
                $cond: [
                  {
                    $in: [
                      "$type",

                      [
                        "platform_commission",
                        "commission_refund",
                      ],
                    ],
                  },

                  {
                    $multiply: [
                      "$amount",
                      -1,
                    ],
                  },

                  0,
                ],
              },
            },

            processingFees: {
              $sum: {
                $cond: [
                  {
                    $in: [
                      "$type",

                      [
                        "processing_fee",
                        "fee_refund",
                      ],
                    ],
                  },

                  {
                    $multiply: [
                      "$amount",
                      -1,
                    ],
                  },

                  0,
                ],
              },
            },

            netEarnings: {
              $sum: {
                $cond: [
                  {
                    $not: [
                      {
                        $in: [
                          "$type",

                          [
                            "transfer",
                          ],
                        ],
                      },
                    ],
                  },

                  "$amount",

                  0,
                ],
              },
            },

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

            settlementBalance: {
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

            refundTotal: {
              $sum: {
                $cond: [
                  {
                    $eq: [
                      "$type",
                      "refund",
                    ],
                  },

                  {
                    $abs:
                      "$amount",
                  },

                  0,
                ],
              },
            },

            disputeTotal: {
              $sum: {
                $cond: [
                  {
                    $in: [
                      "$type",

                      [
                        "dispute",
                        "dispute_fee",
                        "dispute_won",
                      ],
                    ],
                  },

                  {
                    $multiply: [
                      "$amount",
                      -1,
                    ],
                  },

                  0,
                ],
              },
            },

            recoveryBalance: {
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

        {
          $sort: {
            _id: 1,
          },
        },
      ]),

      Settlement.aggregate<
        SettlementSummaryResult
      >([
        {
          $match: {
            promoterId,

            status:
              "transferred",
          },
        },

        {
          $group: {
            _id:
              "$currency",

            transferredTotal: {
              $sum:
                "$transferAmount",
            },
          },
        },
      ]),

      LedgerEntry.find({
        promoterId,
      })
        .sort({
          createdAt: -1,
        })
        .limit(20)
        .lean(),

      Settlement.find({
        promoterId,
      })
        .sort({
          createdAt: -1,
        })
        .limit(10)
        .lean(),
    ])

    // Currencies with an early payout request still waiting for an admin
    // (or being paid), so the app can show "request sent" instead of the
    // request button.
    const openEarlyPayoutCurrencies =
      new Set<string>(
        await EarlyPayoutRequest.distinct(
          "currency",
          {
            promoterId,
            status: {
              $in: [
                "requested",
                "approved",
                "processing",
              ],
            },
          },
        ),
      )

    const transferredMap =
      new Map(
        settlementSummaries.map(
          (
            summary,
          ) => [
            summary._id,

            summary
              .transferredTotal,
          ],
        ),
      )

    const summaries =
      ledgerSummaries.map(
        (
          summary,
        ) => {
          const recoverableDebit =
            Math.max(
              0,

              -summary
                .recoveryBalance,
            )

          const nonRecoveryAvailableBalance =
            summary
              .availableBalance -
            summary
              .recoveryBalance

          const fundsAvailableToOffsetRecovery =
            Math.max(
              0,

              summary
                .pendingBalance +
                nonRecoveryAvailableBalance,
            )

          const effectiveRecoveryBalance =
            Math.max(
              0,

              recoverableDebit -
                fundsAvailableToOffsetRecovery,
            )

          const effectivePendingBalance =
            Math.max(
              0,

              summary
                .pendingBalance +
                Math.min(
                  0,

                  summary
                    .availableBalance,
                ),
            )

          return {
            currency:
              summary._id,

            grossSales:
              summary.grossSales,

            platformCommission:
              Math.max(
                0,

                summary
                  .platformCommission,
              ),

            processingFees:
              Math.max(
                0,

                summary
                  .processingFees,
              ),

            netEarnings:
              summary.netEarnings,

            pendingBalance:
              effectivePendingBalance,

            availableBalance:
              summary
                .availableBalance,

            settlementBalance:
              summary
                .settlementBalance,

            transferredTotal:
              transferredMap.get(
                summary._id,
              ) ?? 0,

            refundTotal:
              summary.refundTotal,

            disputeTotal:
              Math.max(
                0,

                summary
                  .disputeTotal,
              ),

            recoveryBalance:
              effectiveRecoveryBalance,
              
            earlyPayoutMaximum:
              effectivePendingBalance,

            earlyPayoutRequested:
              openEarlyPayoutCurrencies.has(
                summary._id,
              ),
          }
        },
      )

    return jsonResponse({
      success: true,

      finance: {
        currentCommissionRateBps,

        connectEnabled:
          process.env
            .STRIPE_CONNECT_ENABLED ===
          "true",

        summaries,

        activity: {
          entries:
            recentEntries.map(
              (
                entry,
              ) => ({
                id:
                  entry._id
                    .toString(),

                type:
                  entry.type,

                descriptionCode:
                  entry
                    .descriptionCode,

                amount:
                  entry.amount,

                currency:
                  entry.currency,

                status:
                  entry.status,

                createdAt:
                  entry.createdAt
                    .toISOString(),

                commissionRateBps:
                  entry.type ===
                    "platform_commission" &&
                  typeof entry.metadata
                    ?.rateBps ===
                    "number"
                    ? entry
                        .metadata
                        .rateBps
                    : null,
              }),
            ),

          settlements:
            recentSettlements.map(
              (
                settlement,
              ) => ({
                id:
                  settlement._id
                    .toString(),

                settlementNumber:
                  settlement
                    .settlementNumber,

                currency:
                  settlement
                    .currency,

                transferAmount:
                  settlement
                    .transferAmount,

                status:
                  settlement.status,

                eligibleAt:
                  settlement
                    .eligibleAt
                    .toISOString(),

                transferredAt:
                  settlement
                    .transferredAt
                    ?.toISOString() ??
                  null,
              }),
            ),
        },
      },
    })
  } catch (error) {
    console.error(
      "Mobile finance dashboard failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,

        error:
          "finance_dashboard_failed",
      },
      500,
    )
  }
}