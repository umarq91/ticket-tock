import mongoose, {
  Types,
} from "mongoose"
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
  createSupportMessageSchema,
} from "@/lib/validation/supportTicket"
import SupportMessage from "@/models/SupportMessage"
import SupportTicket from "@/models/SupportTicket"

interface SupportMessageRouteProps {
  params: Promise<{
    ticketId: string
  }>
}

export async function GET(
  _request: NextRequest,
  {
    params,
  }: SupportMessageRouteProps,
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
    )
      .select(
        "createdById",
      )
      .lean()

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

  const messageQuery:
    Record<string, unknown> = {
    ticketId:
      ticket._id,
  }

  if (!staff) {
    messageQuery.internalNote =
      false
  }

  const messages =
    await SupportMessage.find(
      messageQuery,
    )
      .sort({
        createdAt: 1,
      })
      .lean()

  return apiSuccess({
    messages:
      messages.map(
        (message) => ({
          id:
            message._id.toString(),

          authorId:
            message.authorId.toString(),

          authorRole:
            message.authorRole,

          body:
            message.body,

          internalNote:
            message.internalNote,

          createdAt:
            message.createdAt,
        }),
      ),
  })
}

export async function POST(
  request: NextRequest,
  {
    params,
  }: SupportMessageRouteProps,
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
    createSupportMessageSchema.safeParse(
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

  const input =
    validationResult.data

  if (
    input.internalNote &&
    !staff
  ) {
    return apiError(
      "internal_note_not_allowed",
      403,
    )
  }

  if (
    ticket.status ===
    "closed" &&
    !staff
  ) {
    return apiError(
      "support_ticket_closed",
      409,
    )
  }

  const databaseSession =
    await mongoose.startSession()

  try {
    let createdMessageId:
      | string
      | undefined

    await databaseSession.withTransaction(
      async () => {
        const now =
          new Date()

        const [
          message,
        ] =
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
                  input.internalNote,
              },
            ],
            {
              session:
                databaseSession,
            },
          )

        if (!message) {
          throw new Error(
            "support_message_creation_failed",
          )
        }

        createdMessageId =
          message._id.toString()

        ticket.lastMessageAt =
          now

        ticket.lastMessageById =
          new Types.ObjectId(
            session.user.id,
          )

        if (
          !input.internalNote
        ) {
          if (staff) {
            ticket.status =
              "waiting_on_customer"

            ticket.customerUnread =
              true

            ticket.staffUnread =
              false
          } else {
            ticket.status =
              "waiting_on_support"

            ticket.customerUnread =
              false

            ticket.staffUnread =
              true

            ticket.resolvedAt =
              null

            ticket.closedAt =
              null
          }
        }

        await ticket.save({
          session:
            databaseSession,
        })
      },
    )

    if (!createdMessageId) {
      return apiError(
        "support_message_creation_failed",
        500,
      )
    }

    await syncNotifications("support_ticket", ticketId)

    if (!staff && !input.internalNote) {
      await notifyAdminsOfSupportActivity({
        ticketId,
        ticketNumber: ticket.ticketNumber,
        subject: ticket.subject,
        activity: "reply",
        actorRole: session.user.role,
        eventId: `message:${createdMessageId}`,
      })
    }

    return apiSuccess(
      {
        message: {
          id: createdMessageId,
        },
      },
      201,
    )
  } catch (error) {
    console.error(
      "Support message creation error:",
      error,
    )

    return apiError(
      "support_message_creation_failed",
      500,
    )
  } finally {
    await databaseSession.endSession()
  }
}