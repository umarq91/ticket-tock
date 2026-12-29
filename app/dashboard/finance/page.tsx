import type {
    Metadata,
} from "next"
import Link from "next/link"
import {
    redirect,
} from "next/navigation"
import {
    Types,
} from "mongoose"
import {
    CircleDollarSign,
} from "lucide-react"
import {
    getTranslations,
} from "next-intl/server"

import {
    FinancialActivity,
    type FinancialActivityItem,
    type SettlementActivityItem,
} from "@/components/promoter/FinancialActivity"
import {
    FinancialSummary,
    type CurrencyFinancialSummary,
} from "@/components/promoter/FinancialSummary"
import {
    requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
    dbConnect,
} from "@/lib/dbConnect"
import LedgerEntry from "@/models/LedgerEntry"
import Settlement from "@/models/Settlement"
import EarlyPayoutRequest from "@/models/EarlyPayoutRequest"
import { getPlatformFeeDefaults } from "@/lib/commerce/getPlatformFeeDefaults"
import User from "@/models/User"

import { Handoff } from "@/components/motion"
import { DetailsGroup, DetailsRow, EmptyState, Page, PageHeader } from "@/components/ui/Page"

export const dynamic =
    "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
    const t =
        await getTranslations(
            "FinancialDashboard",
        )

    return {
        title:
            t("metadata.title"),

        description:
            t(
                "metadata.description",
            ),

        robots: {
            index: false,
            follow: false,
        },
    }
}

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

export default async function FinancialDashboardPage({
    searchParams,
}: {
    searchParams: Promise<{ repayment?: string | string[] }>
}) {
    // Back from Stripe after repaying a balance.
    const { repayment } = await searchParams
    const ui = await getTranslations("UiDashboard.repayment")
    const back = await getTranslations("DashboardBack")
    const payouts = await getTranslations("PayoutsPage")
    const [
        user,
        t,
    ] = await Promise.all([
        requireCurrentUser(),

        getTranslations(
            "FinancialDashboard",
        ),
    ])

    if (
        user.role !==
        "promoter" &&
        user.role !== "admin"
    ) {
        redirect(
            "/unauthorised",
        )
    }

    await dbConnect()

    const [
        promoterAccount,
        feeDefaults,
    ] = await Promise.all([
        User.findById(
            user.id,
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
        LedgerEntry.aggregate<LedgerSummaryResult>([
            {
                $match: {
                    promoterId:
                        new Types.ObjectId(
                            user.id,
                        )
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
                                    $not: {
                                        $in: [
                                            "$type",
                                            [
                                                "transfer",
                                            ],
                                        ],
                                    },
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

        Settlement.aggregate<SettlementSummaryResult>([
            {
                $match: {
                    promoterId:
                        new Types.ObjectId(
                            user.id,
                        ),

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
            promoterId:
                new Types.ObjectId(
                    user.id,
                )
        })
            .sort({
                createdAt: -1,
            })
            .limit(20)
            .lean(),

        Settlement.find({
            promoterId:
                new Types.ObjectId(
                    user.id,
                )
        })
            .sort({
                createdAt: -1,
            })
            .limit(10)
            .lean(),
    ])

    // Early payout requests still waiting for review, one per currency, so
    // the page shows them instead of the request button.
    const openEarlyPayoutRequests =
        await EarlyPayoutRequest.find({
            promoterId:
                new Types.ObjectId(
                    user.id,
                ),
            status: {
                $in: [
                    "requested",
                    "approved",
                    "processing",
                ],
            },
        })
            .select(
                "currency requestedAmount requestedAt status",
            )
            .lean()

    const openEarlyPayouts =
        Object.fromEntries(
            openEarlyPayoutRequests.map(
                (request) => [
                    request.currency,
                    {
                        amount:
                            request.requestedAmount,
                        requestedAt:
                            request.requestedAt
                                .toISOString(),
                    },
                ],
            ),
        )

    const transferredMap =
        new Map(
            settlementSummaries.map(
                (summary) => [
                    summary._id,
                    summary.transferredTotal,
                ],
            ),
        )

    const summaries:
        CurrencyFinancialSummary[] =
        ledgerSummaries.map(
            (summary) => {
                const recoverableDebit =
                    Math.max(
                        0,
                        -summary.recoveryBalance,
                    )

                const nonRecoveryAvailableBalance =
                    summary.availableBalance -
                    summary.recoveryBalance

                const fundsAvailableToOffsetRecovery =
                    Math.max(
                        0,
                        summary.pendingBalance +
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
                        summary.pendingBalance +
                        Math.min(
                            0,
                            summary.availableBalance,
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
                            summary.platformCommission,
                        ),

                    processingFees:
                        Math.max(
                            0,
                            summary.processingFees,
                        ),

                    netEarnings:
                        summary.netEarnings,

                    pendingBalance:
                        effectivePendingBalance,

                    availableBalance:
                        summary.availableBalance,

                    settlementBalance:
                        summary.settlementBalance,

                    transferredTotal:
                        transferredMap.get(
                            summary._id,
                        ) ?? 0,

                    refundTotal:
                        summary.refundTotal,

                    disputeTotal:
                        Math.max(
                            0,
                            summary.disputeTotal,
                        ),

                    recoveryBalance:
                        effectiveRecoveryBalance,
                }
            },
        )

    const activityEntries:
        FinancialActivityItem[] =
        recentEntries.map(
            (entry) => ({
                id:
                    entry._id.toString(),

                type:
                    entry.type,

                descriptionCode:
                    entry.descriptionCode,

                amount:
                    entry.amount,

                currency:
                    entry.currency,

                status:
                    entry.status,

                createdAt:
                    entry.createdAt.toISOString(),

                commissionRateBps:
                    entry.type ===
                        "platform_commission" &&
                        typeof entry.metadata
                            ?.rateBps ===
                        "number"
                        ? entry.metadata.rateBps
                        : null,
            }),
        )

    const settlementItems:
        SettlementActivityItem[] =
        recentSettlements.map(
            (settlement) => ({
                id:
                    settlement._id.toString(),

                settlementNumber:
                    settlement.settlementNumber,

                currency:
                    settlement.currency,

                transferAmount:
                    settlement.transferAmount,

                status:
                    settlement.status,

                eligibleAt:
                    settlement.eligibleAt.toISOString(),

                transferredAt:
                    settlement.transferredAt?.toISOString() ??
                    null,
            }),
        )

    const connectEnabled =
        process.env
            .STRIPE_CONNECT_ENABLED ===
        "true"

    return (
        <Page>
            <PageHeader
                back={{ href: "/dashboard", label: back("label") }}
                title={t("title")}
                action={connectEnabled && (
                    <Link href="/dashboard/payouts" className="tt-secondary">{t("payoutSettings")}</Link>
                )}
            />

            <Handoff>
                {(repayment === "success" || repayment === "cancelled") && (
                    <div role="status" className={`mb-6 border-l-2 bg-surface p-4 ${repayment === "success" ? "border-lime" : "border-warning"}`}>
                        <p className="text-sm font-bold text-white">{ui(`${repayment}.title`)}</p>
                        <p className="mt-1 text-sm leading-6 text-muted">{ui(`${repayment}.body`)}</p>
                    </div>
                )}

                {!connectEnabled && (
                    <div className="mb-6 border-l-2 border-warning bg-surface p-4">
                        <p className="text-sm font-bold text-white">{t("connectDisabled.title")}</p>
                        <p className="mt-1 text-sm leading-6 text-muted">{t("connectDisabled.description")}</p>
                    </div>
                )}

                {summaries.length === 0 ? (
                    <EmptyState icon={CircleDollarSign} title={t("empty.title")} description={t("empty.description")} />
                ) : (
                    <>
                        <FinancialSummary
                            summaries={summaries}
                            openEarlyPayouts={openEarlyPayouts}
                            currentCommissionRateBps={currentCommissionRateBps}
                        />
                        <FinancialActivity entries={activityEntries} settlements={settlementItems} />
                    </>
                )}

                <DetailsGroup className="mt-12">
                    <DetailsRow title={payouts("holding.title")}>{payouts("holding.description")}</DetailsRow>
                    {summaries.length > 1 && (
                        <DetailsRow title={payouts("currency.title")}>
                            {summaries.map(({ currency }) => <p key={currency}>{t("currencyNotice", { currency })}</p>)}
                        </DetailsRow>
                    )}
                </DetailsGroup>
            </Handoff>
        </Page>
    )
}
