import {
  Types,
} from "mongoose"
import type {
  NextRequest,
} from "next/server"

import {
  auth,
} from "@/auth"
import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
import {
  dbConnect,
} from "@/lib/dbConnect"
import { syncNotifications } from "@/lib/notifications/sync"
import {
  updateSupportTicketSchema,
} from "@/lib/validation/supportTicket"
import SupportTicket from "@/models/SupportTicket"
import User from "@/models/User"

interface SupportTicketRouteProps {
  params: Promise<{
    ticketId: string
  }>
}

export async function GET(
  _request: NextRequest,
  {
    params,
  }: SupportTicketRouteProps,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return apiError(
      "authentication_required",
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
    return apiError(
      "invalid_support_ticket_id",
      400,
    )
  }

  await dbConnect()

  const ticket =
    await SupportTicket.findById(
      ticketId,
    ).lean()

  if (!ticket) {
    return apiError(
      "support_ticket_not_found",
      404,
    )
  }

  const staff =
    session.user.role ===
      "rep" ||
    session.user.role ===
      "admin"

  const ownsTicket =
    ticket.createdById.toString() ===
    session.user.id

  if (
    !staff &&
    !ownsTicket
  ) {
    return apiError(
      "support_ticket_access_denied",
      403,
    )
  }

  return apiSuccess({
    ticket: {
      id:
        ticket._id.toString(),

      ticketNumber:
        ticket.ticketNumber,

      createdById:
        ticket.createdById.toString(),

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
        ticket.customerUnread,

      staffUnread:
        ticket.staffUnread,

      lastMessageAt:
        ticket.lastMessageAt,

      resolvedAt:
        ticket.resolvedAt,

      closedAt:
        ticket.closedAt,

      createdAt:
        ticket.createdAt,

      updatedAt:
        ticket.updatedAt,
    },
  })
}

export async function PATCH(
  request: NextRequest,
  {
    params,
  }: SupportTicketRouteProps,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return apiError(
      "authentication_required",
      401,
    )
  }

  const staff =
    session.user.role ===
      "rep" ||
    session.user.role ===
      "admin"

  if (!staff) {
    return apiError(
      "support_staff_required",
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
    return apiError(
      "invalid_support_ticket_id",
      400,
    )
  }

  let requestBody: unknown

  try {
    requestBody =
      await request.json()
  } catch {
    return apiError(
      "invalid_json",
      400,
    )
  }

  const validationResult =
    updateSupportTicketSchema.safeParse(
      requestBody,
    )

  if (
    !validationResult.success
  ) {
    return apiError(
      "validation_failed",
      422,
      validationResult.error.flatten(),
    )
  }

  await dbConnect()

  const input =
    validationResult.data

  if (
    input.assignedToId &&
    !Types.ObjectId.isValid(
      input.assignedToId,
    )
  ) {
    return apiError(
      "invalid_assignee_id",
      400,
    )
  }

  if (
    input.assignedToId
  ) {
    const assignee =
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
        .select("_id")
        .lean()

    if (!assignee) {
      return apiError(
        "support_assignee_not_found",
        404,
      )
    }
  }

  const ticket =
    await SupportTicket.findById(
      ticketId,
    )

  if (!ticket) {
    return apiError(
      "support_ticket_not_found",
      404,
    )
  }

  if (
    input.status
  ) {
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

  if (
    input.priority
  ) {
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

  return apiSuccess({
    ticket: {
      id:
        ticket._id.toString(),

      status:
        ticket.status,

      priority:
        ticket.priority,

      assignedToId:
        ticket.assignedToId
          ?.toString() ??
        null,

      resolvedAt:
        ticket.resolvedAt,

      closedAt:
        ticket.closedAt,
    },
  })
}