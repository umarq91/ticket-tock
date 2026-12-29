import { localeSchema } from "@/lib/validation/locale"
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

import Event from "@/models/Event"
import Order from "@/models/Order"
import TicketRefund from "@/models/TicketRefund"
import User from "@/models/User"

import {
  REFUND_STATUSES,
} from "@/types/commerce"

export const runtime =
  "nodejs"

const querySchema =
  z.object({
    locale:
      localeSchema
        .default("es-MX"),

    status:
      z.enum(
        REFUND_STATUSES,
      )
        .default("requested"),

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

function selectEventContent(
  content: {
    es?: {
      title?: string
    } | null

    en?: {
      title?: string
    } | null

    pt?: {
      title?: string
    } | null
  } | null | undefined,

  locale:
    | "en"
    | "es-MX"
    | "pt-BR",
) {
  if (locale === "pt-BR") {
    return (
      content?.pt ??
      content?.es ??
      content?.en ??
      null
    )
  }

  if (locale === "en") {
    return (
      content?.en ??
      content?.es ??
      content?.pt ??
      null
    )
  }

  return (
    content?.es ??
    content?.en ??
    content?.pt ??
    null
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
      locale:
        url.searchParams.get(
          "locale",
        ) ?? undefined,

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
    locale,
    status,
    query,
    page,
    pageSize,
  } = validation.data

  try {
    await dbConnect()

    const [
      refunds,
      requestedCount,
      failedCount,
      requiresRecoveryCount,
    ] = await Promise.all([
      TicketRefund.find({
        status,
      })
        .sort({
          requestedAt: 1,
        })
        .lean(),

      TicketRefund.countDocuments({
        status:
          "requested",
      }),

      TicketRefund.countDocuments({
        status:
          "failed",
      }),

      TicketRefund.countDocuments({
        requiresRecovery:
          true,
      }),
    ])

    const customerIds =
      [
        ...new Set(
          refunds.map(
            refund =>
              refund.customerId
                .toString(),
          ),
        ),
      ]

    const eventIds =
      [
        ...new Set(
          refunds.map(
            refund =>
              refund.eventId
                .toString(),
          ),
        ),
      ]

    const orderIds =
      [
        ...new Set(
          refunds.map(
            refund =>
              refund.orderId
                .toString(),
          ),
        ),
      ]

    const [
      customers,
      events,
      orders,
    ] = await Promise.all([
      customerIds.length > 0
        ? User.find({
            _id: {
              $in:
                customerIds,
            },
          })
            .select(
              [
                "name",
                "email",
              ].join(" "),
            )
            .lean()
        : [],

      eventIds.length > 0
        ? Event.find({
            _id: {
              $in:
                eventIds,
            },
          })
            .select(
              [
                "content",
                "startsAt",
                "timezone",
              ].join(" "),
            )
            .lean()
        : [],

      orderIds.length > 0
        ? Order.find({
            _id: {
              $in:
                orderIds,
            },
          })
            .select(
              [
                "orderNumber",
                "subtotal",
                "customerServiceFee",
                "total",
                "currency",
              ].join(" "),
            )
            .lean()
        : [],
    ])

    const customerMap =
      new Map(
        customers.map(
          customer => [
            customer._id
              .toString(),

            customer,
          ],
        ),
      )

    const eventMap =
      new Map(
        events.map(
          event => [
            event._id
              .toString(),

            event,
          ],
        ),
      )

    const orderMap =
      new Map(
        orders.map(
          order => [
            order._id
              .toString(),

            order,
          ],
        ),
      )

    const enrichedRefunds =
      refunds.map(
        refund => {
          const customer =
            customerMap.get(
              refund.customerId
                .toString(),
            )

          const event =
            eventMap.get(
              refund.eventId
                .toString(),
            )

          const order =
            orderMap.get(
              refund.orderId
                .toString(),
            )

          const eventContent =
            event
              ? selectEventContent(
                  event.content,
                  locale,
                )
              : null

          const maximumServiceFeeRefund =
            order &&
            order.subtotal > 0
              ? Math.round(
                  order.customerServiceFee *
                  (
                    refund.ticketSubtotal /
                    order.subtotal
                  ),
                )
              : 0

          return {
            id:
              refund._id
                .toString(),

            status:
              refund.status,

            customer: {
              id:
                refund.customerId
                  .toString(),

              name:
                customer?.name ??
                null,

              email:
                customer?.email ??
                null,
            },

            event:
              event
                ? {
                    id:
                      event._id
                        .toString(),

                    title:
                      eventContent
                        ?.title ??
                      "Unknown event",

                    startsAt:
                      event.startsAt
                        .toISOString(),

                    timezone:
                      event.timezone,
                  }
                : null,

            order:
              order
                ? {
                    id:
                      order._id
                        .toString(),

                    orderNumber:
                      order.orderNumber,

                    subtotal:
                      order.subtotal,

                    customerServiceFee:
                      order.customerServiceFee,

                    total:
                      order.total,

                    currency:
                      order.currency,
                  }
                : null,

            ticketIds:
              refund.ticketIds.map(
                ticketId =>
                  ticketId
                    .toString(),
              ),

            ticketCount:
              refund.ticketIds.length,

            ticketSubtotal:
              refund.ticketSubtotal,

            taxAmount:
              refund.taxAmount,

            normalRefundAmount:
              refund.ticketSubtotal +
              refund.taxAmount,

            maximumServiceFeeRefund,

            includeServiceFee:
              refund.includeServiceFee,

            serviceFeeAmount:
              refund.serviceFeeAmount,

            amount:
              refund.amount,

            reason:
              refund.reason,

            reviewNote:
              refund.reviewNote,

            requestedAt:
              refund.requestedAt
                .toISOString(),

            reviewedAt:
              refund.reviewedAt
                ? refund.reviewedAt
                    .toISOString()
                : null,

            approvedAt:
              refund.approvedAt
                ? refund.approvedAt
                    .toISOString()
                : null,

            rejectedAt:
              refund.rejectedAt
                ? refund.rejectedAt
                    .toISOString()
                : null,

            completedAt:
              refund.completedAt
                ? refund.completedAt
                    .toISOString()
                : null,

            failedAt:
              refund.failedAt
                ? refund.failedAt
                    .toISOString()
                : null,

            failureReason:
              refund.failureReason,

            requiresRecovery:
              refund.requiresRecovery,

            stripeRefundId:
              refund.stripeRefundId,
          }
        },
      )

    const normalizedQuery =
      query
        .trim()
        .toLocaleLowerCase()

    const filteredRefunds =
      normalizedQuery
        ? enrichedRefunds.filter(
            refund =>
              includesSearch(
                refund.id,
                normalizedQuery,
              ) ||
              includesSearch(
                refund.customer.name,
                normalizedQuery,
              ) ||
              includesSearch(
                refund.customer.email,
                normalizedQuery,
              ) ||
              includesSearch(
                refund.event?.title,
                normalizedQuery,
              ) ||
              includesSearch(
                refund.order
                  ?.orderNumber,
                normalizedQuery,
              ) ||
              includesSearch(
                refund.reason,
                normalizedQuery,
              ),
          )
        : enrichedRefunds

    const totalResults =
      filteredRefunds.length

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

    const paginatedRefunds =
      filteredRefunds.slice(
        startIndex,
        startIndex +
          pageSize,
      )

    return jsonResponse({
      success: true,

      refunds:
        paginatedRefunds,

      statistics: {
        requested:
          requestedCount,

        failed:
          failedCount,

        requiresRecovery:
          requiresRecoveryCount,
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
      "Mobile admin refund queue failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "refund_queue_failed",
      },
      500,
    )
  }
}