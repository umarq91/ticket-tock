import {
  Types,
} from "mongoose"

import {
  NextResponse,
} from "next/server"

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
  updateSupportTicketSchema,
} from "@/lib/validation/supportTicket"

import SupportMessage from "@/models/SupportMessage"
import SupportTicket from "@/models/SupportTicket"
import User from "@/models/User"

export const runtime =
  "nodejs"

interface RouteProps {
  params: Promise<{
    ticketId: string
  }>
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
  {
    params,
  }: RouteProps,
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

  const {
    ticketId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      ticketId,
    )
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_support_ticket_id",
      },
      400,
    )
  }

  try {
    await dbConnect()

    const ticket =
      await SupportTicket.findById(
        ticketId,
      ).lean()

    if (!ticket) {
      return jsonResponse(
        {
          success: false,
          error:
            "support_ticket_not_found",
        },
        404,
      )
    }

    const staff =
      isSupportStaff(
        mobileUser.role,
      )

    const ownsTicket =
      ticket.createdById
        .toString() ===
      mobileUser.id

    if (
      !staff &&
      !ownsTicket
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            "support_ticket_access_denied",
        },
        403,
      )
    }

    const messageFilter:
      Record<string, unknown> = {
      ticketId:
        ticket._id,
    }

    if (!staff) {
      messageFilter.internalNote =
        false
    }

    const [
      messages,
      assignees,
    ] = await Promise.all([
      SupportMessage.find(
        messageFilter,
      )
        .sort({
          createdAt: 1,
        })
        .lean(),

      staff
        ? User.find({
            role: {
              $in: [
                "rep",
                "admin",
              ],
            },

            accountStatus:
              "active",
          })
            .select(
              [
                "name",
                "role",
              ].join(" "),
            )
            .sort({
              name: 1,
            })
            .lean()
        : Promise.resolve([]),
    ])

    const relatedUserIds =
      [
        ...new Set(
          [
            ticket.createdById
              .toString(),

            ticket.assignedToId
              ?.toString(),

            ...messages.map(
              message =>
                message.authorId
                  .toString(),
            ),
          ].filter(
            (
              value,
            ): value is string =>
              Boolean(
                value,
              ),
          ),
        ),
      ]

    const relatedUsers =
      relatedUserIds.length > 0
        ? await User.find({
            _id: {
              $in:
                relatedUserIds,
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
        relatedUsers.map(
          user => [
            user._id
              .toString(),

            user,
          ],
        ),
      )

    const creator =
      userMap.get(
        ticket.createdById
          .toString(),
      )

    const assignedUser =
      ticket.assignedToId
        ? userMap.get(
            ticket.assignedToId
              .toString(),
          )
        : null

    await SupportTicket.updateOne(
      {
        _id:
          ticket._id,
      },
      {
        $set: staff
          ? {
              staffUnread:
                false,
            }
          : {
              customerUnread:
                false,
            },
      },
    )

    const serializedAssignees =
      assignees
        .filter(
          assignee =>
            assignee.role ===
              "rep" ||
            assignee.role ===
              "admin",
        )
        .map(
          assignee => ({
            id:
              assignee._id
                .toString(),

            name:
              assignee.name,

            role:
              assignee.role as
                | "rep"
                | "admin",
          }),
        )

    return jsonResponse({
      success: true,

      ticket: {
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

        customerUnread:
          staff
            ? ticket.customerUnread
            : false,

        staffUnread:
          staff
            ? false
            : ticket.staffUnread,

        lastMessageAt:
          ticket.lastMessageAt
            .toISOString(),

        resolvedAt:
          ticket.resolvedAt
            ? ticket.resolvedAt
                .toISOString()
            : null,

        closedAt:
          ticket.closedAt
            ? ticket.closedAt
                .toISOString()
            : null,

        createdAt:
          ticket.createdAt
            .toISOString(),

        updatedAt:
          ticket.updatedAt
            .toISOString(),

        staff,

        canReply:
          staff ||
          ticket.status !==
            "closed",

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
          assignedUser &&
          (
            assignedUser.role ===
              "rep" ||
            assignedUser.role ===
              "admin"
          )
            ? {
                id:
                  assignedUser._id
                    .toString(),

                name:
                  assignedUser.name,

                role:
                  assignedUser.role,
              }
            : null,

        assignees:
          serializedAssignees,

        messages:
          messages.map(
            message => {
              const author =
                userMap.get(
                  message.authorId
                    .toString(),
                )

              return {
                id:
                  message._id
                    .toString(),

                authorId:
                  message.authorId
                    .toString(),

                authorRole:
                  message.authorRole,

                authorName:
                  author?.name ??
                  "Unknown user",

                body:
                  message.body,

                internalNote:
                  message.internalNote,

                createdAt:
                  message.createdAt
                    .toISOString(),

                ownMessage:
                  message.authorId
                    .toString() ===
                  mobileUser.id,
              }
            },
          ),
      },
    })
  } catch (error) {
    console.error(
      "Mobile support ticket loading failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "support_ticket_loading_failed",
      },
      500,
    )
  }
}

export async function PATCH(
  request: Request,
  {
    params,
  }: RouteProps,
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
    !isSupportStaff(
      mobileUser.role,
    )
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "support_staff_required",
      },
      403,
    )
  }

  const {
    ticketId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      ticketId,
    )
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_support_ticket_id",
      },
      400,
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
    updateSupportTicketSchema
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

  if (
    input.status ===
      undefined &&
    input.priority ===
      undefined &&
    input.assignedToId ===
      undefined
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "support_ticket_update_required",
      },
      422,
    )
  }

  if (
    input.assignedToId &&
    !Types.ObjectId.isValid(
      input.assignedToId,
    )
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_assignee_id",
      },
      400,
    )
  }

  try {
    await dbConnect()

    let assignee:
      | {
          _id: Types.ObjectId
          name: string
          role: string
        }
      | null =
      null

    if (
      input.assignedToId
    ) {
      assignee =
        await User.findOne({
          _id:
            input.assignedToId,

          role: {
            $in: [
              "rep",
              "admin",
            ],
          },

          accountStatus:
            "active",
        })
          .select(
            [
              "_id",
              "name",
              "role",
            ].join(" "),
          )
          .lean()

      if (!assignee) {
        return jsonResponse(
          {
            success: false,
            error:
              "support_assignee_not_found",
          },
          404,
        )
      }
    }

    const ticket =
      await SupportTicket.findById(
        ticketId,
      )

    if (!ticket) {
      return jsonResponse(
        {
          success: false,
          error:
            "support_ticket_not_found",
        },
        404,
      )
    }

    if (input.status) {
      ticket.status =
        input.status

      if (
        input.status ===
        "resolved"
      ) {
        ticket.resolvedAt =
          new Date()

        ticket.closedAt =
          null
      } else if (
        input.status ===
        "closed"
      ) {
        ticket.closedAt =
          new Date()
      } else {
        ticket.resolvedAt =
          null

        ticket.closedAt =
          null
      }
    }

    if (input.priority) {
      ticket.priority =
        input.priority
    }

    if (
      input.assignedToId !==
      undefined
    ) {
      ticket.assignedToId =
        input.assignedToId
          ? new Types.ObjectId(
              input.assignedToId,
            )
          : null
    }

    await ticket.save()
    await syncNotifications("support_ticket", ticket._id)

    return jsonResponse({
      success: true,

      ticket: {
        id:
          ticket._id
            .toString(),

        status:
          ticket.status,

        priority:
          ticket.priority,

        assignedToId:
          ticket.assignedToId
            ?.toString() ??
          null,

        resolvedAt:
          ticket.resolvedAt
            ? ticket.resolvedAt
                .toISOString()
            : null,

        closedAt:
          ticket.closedAt
            ? ticket.closedAt
                .toISOString()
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
      },
    })
  } catch (error) {
    console.error(
      "Mobile support ticket update failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "support_ticket_update_failed",
      },
      500,
    )
  }
}