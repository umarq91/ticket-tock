import {
  NextResponse,
} from "next/server"

import {
  z,
} from "zod"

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

import EarlyPayoutRequest, {
  EARLY_PAYOUT_REQUEST_STATUSES,
} from "@/models/EarlyPayoutRequest"

import User from "@/models/User"

export const runtime =
  "nodejs"

const querySchema =
  z.object({
    status:
      z.enum([
        "all",
        ...EARLY_PAYOUT_REQUEST_STATUSES,
      ])
        .default("all"),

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
        .default(20),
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

function includesSearch(
  value:
    | string
    | null
    | undefined,

  query: string,
) {
  return (
    value
      ?.toLocaleLowerCase()
      .includes(
        query,
      ) ??
    false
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

    const requestFilter =
      status === "all"
        ? {}
        : {
            status,
          }

    const [
      payoutRequests,
      awaitingReviewCount,
      processingCount,
      failedCount,
    ] = await Promise.all([
      EarlyPayoutRequest.find(
        requestFilter,
      )
        .sort({
          requestedAt:
            -1,
        })
        .lean(),

      EarlyPayoutRequest.countDocuments({
        status:
          "requested",
      }),

      EarlyPayoutRequest.countDocuments({
        status:
          "processing",
      }),

      EarlyPayoutRequest.countDocuments({
        status:
          "failed",
      }),
    ])

    const promoterIds =
      [
        ...new Set(
          payoutRequests.map(
            payoutRequest =>
              payoutRequest
                .promoterId
                .toString(),
          ),
        ),
      ]

    const promoters =
      promoterIds.length > 0
        ? await User.find({
            _id: {
              $in:
                promoterIds,
            },
          })
            .select(
              [
                "name",
                "email",
              ].join(" "),
            )
            .lean()
        : []

    const promoterMap =
      new Map(
        promoters.map(
          promoter => [
            promoter._id
              .toString(),

            promoter,
          ],
        ),
      )

    const enrichedRequests =
      payoutRequests.map(
        payoutRequest => {
          const promoter =
            promoterMap.get(
              payoutRequest
                .promoterId
                .toString(),
            )

          return {
            id:
              payoutRequest._id
                .toString(),

            promoter: {
              id:
                payoutRequest
                  .promoterId
                  .toString(),

              name:
                promoter?.name ??
                null,

              email:
                promoter?.email ??
                null,
            },

            currency:
              payoutRequest.currency,

            ledgerEntryIds:
              payoutRequest
                .ledgerEntryIds
                .map(
                  entryId =>
                    entryId
                      .toString(),
                ),

            ledgerEntryCount:
              payoutRequest
                .ledgerEntryIds
                .length,

            pendingAmount:
              payoutRequest
                .pendingAmount,

            recoveryOffset:
              payoutRequest
                .recoveryOffset,

            requestedAmount:
              payoutRequest
                .requestedAmount,

            approvedTransferAmount:
              payoutRequest
                .approvedTransferAmount,

            settlementId:
              payoutRequest
                .settlementId
                ?.toString() ??
              null,

            status:
              payoutRequest.status,

            requestedAt:
              payoutRequest
                .requestedAt
                .toISOString(),

            reviewedAt:
              payoutRequest
                .reviewedAt
                ? payoutRequest
                    .reviewedAt
                    .toISOString()
                : null,

            approvedAt:
              payoutRequest
                .approvedAt
                ? payoutRequest
                    .approvedAt
                    .toISOString()
                : null,

            rejectedAt:
              payoutRequest
                .rejectedAt
                ? payoutRequest
                    .rejectedAt
                    .toISOString()
                : null,

            completedAt:
              payoutRequest
                .completedAt
                ? payoutRequest
                    .completedAt
                    .toISOString()
                : null,

            reviewNote:
              payoutRequest
                .reviewNote,

            failureReason:
              payoutRequest
                .failureReason,

            createdAt:
              payoutRequest
                .createdAt
                .toISOString(),

            updatedAt:
              payoutRequest
                .updatedAt
                .toISOString(),
          }
        },
      )

    const normalizedQuery =
      query
        .trim()
        .toLocaleLowerCase()

    const filteredRequests =
      normalizedQuery
        ? enrichedRequests.filter(
            payoutRequest =>
              includesSearch(
                payoutRequest.id,
                normalizedQuery,
              ) ||
              includesSearch(
                payoutRequest
                  .promoter.name,
                normalizedQuery,
              ) ||
              includesSearch(
                payoutRequest
                  .promoter.email,
                normalizedQuery,
              ) ||
              includesSearch(
                payoutRequest
                  .settlementId,
                normalizedQuery,
              ) ||
              includesSearch(
                payoutRequest
                  .currency,
                normalizedQuery,
              ) ||
              includesSearch(
                payoutRequest
                  .failureReason,
                normalizedQuery,
              ),
          )
        : enrichedRequests

    const totalResults =
      filteredRequests.length

    const totalPages =
      Math.max(
        1,
        Math.ceil(
          totalResults /
          pageSize,
        ),
      )

    const startIndex =
      (
        page - 1
      ) * pageSize

    const paginatedRequests =
      filteredRequests.slice(
        startIndex,
        startIndex +
          pageSize,
      )

    return jsonResponse({
      success: true,

      requests:
        paginatedRequests,

      statistics: {
        awaitingReview:
          awaitingReviewCount,

        processing:
          processingCount,

        failed:
          failedCount,
      },

      pagination: {
        page,
        pageSize,
        totalResults,
        totalPages,

        hasNextPage:
          page < totalPages,
      },
    })
  } catch (error) {
    console.error(
      "Mobile admin early payout queue failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "early_payout_queue_failed",
      },
      500,
    )
  }
}