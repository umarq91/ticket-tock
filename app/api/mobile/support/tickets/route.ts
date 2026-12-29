import mongoose from "mongoose"

import {
  NextResponse,
} from "next/server"

import {
  z,
} from "zod"

import {
  dbConnect,
} from "@/lib/dbConnect"
import { syncNotifications } from "@/lib/notifications/sync"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import {
  createSupportTicketNumber,
} from "@/lib/support/createSupportTicketNumber"

import {
  createSupportTicketSchema,
} from "@/lib/validation/supportTicket"

import SupportMessage from "@/models/SupportMessage"
import SupportTicket from "@/models/SupportTicket"
import User from "@/models/User"

import {
  SUPPORT_TICKET_STATUSES,
} from "@/types/support-ticket"

export const runtime =
  "nodejs"

const querySchema =
  z.object({
    filter:
      z.enum([
        "active",
        ...SUPPORT_TICKET_STATUSES,
      ])
        .default("active"),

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

function escapeRegularExpression(
  value: string,
) {
  return value.replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&",
  )
}

function isSupportStaff(
  role: string,
) {
  return (
    role === "rep" ||
    role === "admin"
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

  const url =
    new URL(
      request.url,
    )

  const validation =
    querySchema.safeParse({
      filter:
        url.searchParams.get(
          "filter",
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
    filter,
    query,
    page,
    pageSize,
  } = validation.data

  const staff =
    isSupportStaff(
      mobileUser.role,
    )

  const ownershipFilter:
    Record<string, unknown> =
    staff
      ? {}
      : {
          createdById:
            mobileUser.id,
        }

  const statusFilter:
    Record<string, unknown> =
    filter === "active"
      ? {
          status: {
            $nin: [
              "resolved",
              "closed",
            ],
          },
        }
      : {
          status:
            filter,
        }

  const normalizedQuery =
    query.trim()

  const search =
    normalizedQuery
      ? new RegExp(
          escapeRegularExpression(
            normalizedQuery,
          ),
          "i",
        )
      : null

  const ticketFilter:
    Record<string, unknown> = {
      ...ownershipFilter,
      ...statusFilter,

      ...(search
        ? {
            $or: [
              {
                ticketNumber:
                  search,
              },
              {
                subject:
                  search,
              },
            ],
          }
        : {}),
  }

  const activeFilter:
    Record<string, unknown> = {
      ...ownershipFilter,

      status: {
        $nin: [
          "resolved",
          "closed",
        ],
      },
    }

  const unreadFilter:
    Record<string, unknown> = {
      ...activeFilter,

      [staff
        ? "staffUnread"
        : "customerUnread"]:
        true,
    }

  try {
    await dbConnect()

    const [
      tickets,
      totalResults,
      activeCount,
      unreadCount,
    ] = await Promise.all([
      SupportTicket.find(
        ticketFilter,
      )
        .sort({
          [staff
            ? "staffUnread"
            : "customerUnread"]:
            -1,

          lastMessageAt:
            -1,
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

      SupportTicket.countDocuments(
        ticketFilter,
      ),

      SupportTicket.countDocuments(
        activeFilter,
      ),

      SupportTicket.countDocuments(
        unreadFilter,
      ),
    ])

    const userIds =
      [
        ...new Set(
          tickets
            .flatMap(
              ticket => [
                ticket.createdById
                  .toString(),

                ticket.assignedToId
                  ?.toString(),
              ],
            )
            .filter(
              (
                value,
              ): value is string =>
                Boolean(
                  value,
                ),
            ),
        ),
      ]

    const users =
      userIds.length > 0
        ? await User.find({
            _id: {
              $in:
                userIds,
            },
          })
            .select(
              [
                "name",
                "email",
                "role",
              ].join(" "),
            )
            .lean()
        : []

    const userMap =
      new Map(
        users.map(
          user => [
            user._id
              .toString(),

            user,
          ],
        ),
      )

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

      tickets:
        tickets.map(
          ticket => {
            const creator =
              userMap.get(
                ticket.createdById
                  .toString(),
              )

            const assignee =
              ticket.assignedToId
                ? userMap.get(
                    ticket.assignedToId
                      .toString(),
                  )
                : null

            return {
              id:
                ticket._id
                  .toString(),

              ticketNumber:
                ticket.ticketNumber,

              createdById:
                ticket.createdById
                  .toString(),

              assignedToId:
                ticket.assignedToId
                  ?.toString() ??
                null,

              subject:
                ticket.subject,

              category:
                ticket.category,

              priority:
                ticket.priority,

              status:
                ticket.status,

              unread:
                staff
                  ? ticket.staffUnread
                  : ticket.customerUnread,

              lastMessageAt:
                ticket.lastMessageAt
                  .toISOString(),

              createdAt:
                ticket.createdAt
                  .toISOString(),

              updatedAt:
                ticket.updatedAt
                  .toISOString(),

              creator:
                creator
                  ? {
                      id:
                        creator._id
                          .toString(),

                      name:
                        creator.name,

                      role:
                        creator.role,

                      email:
                        creator.email ??
                        null,
                    }
                  : null,

              assignee:
                assignee &&
                (
                  assignee.role ===
                    "rep" ||
                  assignee.role ===
                    "admin"
                )
                  ? {
                      id:
                        assignee._id
                          .toString(),

                      name:
                        assignee.name,

                      role:
                        assignee.role,
                    }
                  : null,
            }
          },
        ),

      statistics: {
        active:
          activeCount,

        unread:
          unreadCount,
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
      "Mobile support queue failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "support_queue_failed",
      },
      500,
    )
  }
}

export async function POST(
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
      "customer" &&
    mobileUser.role !==
      "promoter"
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "support_ticket_creation_not_allowed",
      },
      403,
    )
  }

  let requestBody: unknown

  try {
    requestBody =
      await request.json()
  } catch {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_json",
      },
      400,
    )
  }

  const validation =
    createSupportTicketSchema
      .safeParse(
        requestBody,
      )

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

  const input =
    validation.data

  try {
    await dbConnect()

    const databaseSession =
      await mongoose
        .startSession()

    try {
      let createdTicket:
        | {
            id: string
            ticketNumber: string
          }
        | null =
        null

      await databaseSession
        .withTransaction(
          async () => {
            const now =
              new Date()

            const ticket =
              new SupportTicket({
                ticketNumber:
                  createSupportTicketNumber(),

                createdById:
                  mobileUser.id,

                assignedToId:
                  null,

                subject:
                  input.subject,

                category:
                  input.category,

                priority:
                  "normal",

                status:
                  "open",

                lastMessageAt:
                  now,

                lastMessageById:
                  mobileUser.id,

                customerUnread:
                  false,

                staffUnread:
                  true,

                resolvedAt:
                  null,

                closedAt:
                  null,
              })

            await ticket.save({
              session:
                databaseSession,
            })

            await SupportMessage.create(
              [
                {
                  ticketId:
                    ticket._id,

                  authorId:
                    mobileUser.id,

                  authorRole:
                    mobileUser.role,

                  body:
                    input.message,

                  internalNote:
                    false,
                },
              ],
              {
                session:
                  databaseSession,
              },
            )

            createdTicket = {
              id:
                ticket._id
                  .toString(),

              ticketNumber:
                ticket.ticketNumber,
            }
          },
        )

      if (!createdTicket) {
        return jsonResponse(
          {
            success: false,
            error:
              "support_ticket_creation_failed",
          },
          500,
        )
      }

      // TypeScript can't see the assignment inside the transaction callback.
      await syncNotifications(
        "support_ticket",
        (createdTicket as { id: string }).id,
      )

      return jsonResponse(
        {
          success: true,
          ticket:
            createdTicket,
        },
        201,
      )
    } finally {
      await databaseSession
        .endSession()
    }
  } catch (error) {
    console.error(
      "Mobile support ticket creation failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "support_ticket_creation_failed",
      },
      500,
    )
  }
}