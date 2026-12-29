import mongoose from "mongoose"
import type {
  NextRequest,
} from "next/server"

import {
  notifyAdminsOfSupportActivity,
} from "@/lib/support/notifyAdminsOfSupportActivity"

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
  createSupportTicketNumber,
} from "@/lib/support/createSupportTicketNumber"
import {
  createSupportTicketSchema,
} from "@/lib/validation/supportTicket"
import SupportMessage from "@/models/SupportMessage"
import SupportTicket from "@/models/SupportTicket"
import {
  SUPPORT_TICKET_STATUSES,
} from "@/types/support-ticket"

export async function GET(
  request: NextRequest,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return apiError(
      "authentication_required",
      401,
    )
  }

  await dbConnect()

  const status =
    request.nextUrl.searchParams.get(
      "status",
    )

  const staff =
    session.user.role ===
    "rep" ||
    session.user.role ===
    "admin"

  const query: Record<
    string,
    unknown
  > = staff
      ? {}
      : {
        createdById:
          session.user.id,
      }

  if (
    status &&
    SUPPORT_TICKET_STATUSES.includes(
      status as
      (typeof SUPPORT_TICKET_STATUSES)[number],
    )
  ) {
    query.status =
      status
  }

  const tickets =
    await SupportTicket.find(
      query,
    )
      .sort({
        staffUnread: -1,
        priority: -1,
        lastMessageAt: -1,
      })
      .limit(200)
      .lean()

  return apiSuccess({
    tickets: tickets.map(
      (ticket) => ({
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

        createdAt:
          ticket.createdAt,

        updatedAt:
          ticket.updatedAt,
      }),
    ),
  })
}

export async function POST(
  request: NextRequest,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return apiError(
      "authentication_required",
      401,
    )
  }

  if (
    session.user.role !==
    "customer" &&
    session.user.role !==
    "promoter"
  ) {
    return apiError(
      "support_ticket_creation_not_allowed",
      403,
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
    createSupportTicketSchema.safeParse(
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

  const databaseSession =
    await mongoose.startSession()

  try {
    let createdTicket:
      | {
        id: string
        ticketNumber: string
      }
      | undefined

    await databaseSession.withTransaction(
      async () => {
        const now =
          new Date()

        const ticket =
          new SupportTicket({
            ticketNumber:
              createSupportTicketNumber(),

            createdById:
              session.user.id,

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
              session.user.id,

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
                session.user.id,

              authorRole:
                session.user.role,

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
            ticket._id.toString(),

          ticketNumber:
            ticket.ticketNumber,
        }
      },
    )

    if (!createdTicket) {
      return apiError(
        "support_ticket_creation_failed",
        500,
      )
    }

    await syncNotifications("support_ticket", createdTicket.id)

    await notifyAdminsOfSupportActivity({
      ticketId: createdTicket.id,
      ticketNumber: createdTicket.ticketNumber,
      subject: input.subject,
      activity: "created",
      actorRole: session.user.role,
      eventId: `ticket:${createdTicket.id}`,
    })

    return apiSuccess(
      {
        ticket: createdTicket,
      },
      201,
    )
  } catch (error) {
    console.error(
      "Support ticket creation error:",
      error,
    )

    return apiError(
      "support_ticket_creation_failed",
      500,
    )
  } finally {
    await databaseSession.endSession()
  }
}