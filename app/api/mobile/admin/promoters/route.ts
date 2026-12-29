import {
    NextResponse,
} from "next/server"

import {
    z,
} from "zod"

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

import User from "@/models/User"

const querySchema =
    z.object({
        status:
            z.enum([
                "all",
                "pending",
                "approved",
                "rejected",
            ])
                .default(
                    "all",
                ),

        query:
            z.string()
                .trim()
                .max(200)
                .default(""),

        page:
            z.coerce
                .number()
                .int()
                .min(1)
                .default(1),

        pageSize:
            z.coerce
                .number()
                .int()
                .min(1)
                .max(100)
                .default(25),
    })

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

function escapeRegularExpression(
    value: string,
) {
    return value.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&",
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

    const url =
        new URL(
            request.url,
        )

    const validation =
        querySchema.safeParse({
            status:
                url.searchParams.get(
                    "status",
                ) ?? undefined,

            query:
                url.searchParams.get(
                    "query",
                ) ?? undefined,

            page:
                url.searchParams.get(
                    "page",
                ) ?? undefined,

            pageSize:
                url.searchParams.get(
                    "pageSize",
                ) ?? undefined,
        })

    if (!validation.success) {
        return jsonResponse(
            {
                success: false,
                error:
                    "validation_failed",

                details:
                    validation.error
                        .flatten(),
            },
            422,
        )
    }

    const {
        status,
        query,
        page,
        pageSize,
    } = validation.data

    try {
        await dbConnect()

        const search =
            query
                ? new RegExp(
                    escapeRegularExpression(
                        query,
                    ),
                    "i",
                )
                : null

        const filter = {
            role: "promoter" as const,

            ...(status !== "all"
                ? {
                    promoterStatus:
                        status,
                }
                : {}),

            ...(search
                ? {
                    $or: [
                        {
                            name: search,
                        },
                        {
                            email: search,
                        },
                    ],
                }
                : {}),
        }

        const [
            promoters,
            totalResults,
            pendingCount,
            approvedCount,
            rejectedCount,
            feeDefaults,
        ] = await Promise.all([
            User.find(
                filter,
            )
                .select(
                    [
                        "name",
                        "email",
                        "promoterStatus",
                        "accountStatus",
                        "emailVerified",
                        "customerServiceFeeRateBps",
                        "platformCommissionRateBps",
                        "createdAt",
                    ].join(" "),
                )
                .sort({
                    promoterStatus: -1,
                    createdAt: -1,
                })
                .skip(
                    (
                        page - 1
                    ) * pageSize,
                )
                .limit(
                    pageSize,
                )
                .lean(),

            User.countDocuments(
                filter,
            ),

            User.countDocuments({
                role:
                    "promoter",

                promoterStatus:
                    "pending",
            }),

            User.countDocuments({
                role:
                    "promoter",

                promoterStatus:
                    "approved",
            }),

            User.countDocuments({
                role:
                    "promoter",

                promoterStatus:
                    "rejected",
            }),

            getPlatformFeeDefaults(),
        ])

        const totalPages =
            Math.max(
                1,
                Math.ceil(
                    totalResults /
                    pageSize,
                ),
            )

        return jsonResponse({
            success: true,

            data: {
                promoters:
                    promoters.map(
                        promoter => ({
                            id:
                                promoter._id
                                    .toString(),

                            name:
                                promoter.name,

                            email:
                                promoter.email,

                            promoterStatus:
                                promoter
                                    .promoterStatus,

                            accountStatus:
                                promoter
                                    .accountStatus,

                            emailVerified:
                                promoter
                                    .emailVerified
                                    ?.toISOString() ??
                                null,

                            customerServiceFeeRateBps:
                                promoter
                                    .customerServiceFeeRateBps ??
                                feeDefaults
                                    .customerServiceFeeRateBps,

                            platformCommissionRateBps:
                                promoter
                                    .platformCommissionRateBps ??
                                feeDefaults
                                    .platformCommissionRateBps,

                            usesDefaultCustomerServiceFee:
                                promoter
                                    .customerServiceFeeRateBps ===
                                null ||
                                promoter
                                    .customerServiceFeeRateBps ===
                                undefined,

                            usesDefaultPlatformCommission:
                                promoter
                                    .platformCommissionRateBps ===
                                null ||
                                promoter
                                    .platformCommissionRateBps ===
                                undefined,

                            createdAt:
                                promoter.createdAt
                                    .toISOString(),
                        }),
                    ),

                counts: {
                    all:
                        pendingCount +
                        approvedCount +
                        rejectedCount,

                    pending:
                        pendingCount,

                    approved:
                        approvedCount,

                    rejected:
                        rejectedCount,
                },

                feeDefaults: {
                    customerServiceFeeRateBps:
                        feeDefaults
                            .customerServiceFeeRateBps,

                    platformCommissionRateBps:
                        feeDefaults
                            .platformCommissionRateBps,
                },

                pagination: {
                    page,
                    pageSize,
                    totalResults,
                    totalPages,

                    hasMore:
                        page <
                        totalPages,
                },
            },
        })
    } catch (error) {
        console.error(
            "Mobile admin promoters failed:",
            error,
        )

        return jsonResponse(
            {
                success: false,
                error:
                    "admin_promoters_failed",
            },
            500,
        )
    }
}