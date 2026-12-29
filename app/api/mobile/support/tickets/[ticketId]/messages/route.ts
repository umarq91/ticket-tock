import mongoose, {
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
  createSupportMessageSchema,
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

export async function POST(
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
    createSupportMessageSchema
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

  const staff =
    isSupportStaff(
      mobileUser.role,
    )

  if (
    input.internalNote &&
    !staff
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "internal_note_not_allowed",
      },
      403,
    )
  }

  try {
    await dbConnect()

    const existingTicket =
      await SupportTicket.findById(
        ticketId,
      )
        .select(
          [
            "createdById",
            "status",
          ].join(" "),
        )
        .lean()

    if (!existingTicket) {
      return jsonResponse(
        {
          success: false,
          error:
            "support_ticket_not_found",
        },
        404,
      )
    }

    const ownsTicket =
      existingTicket.createdById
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

    if (
      existingTicket.status ===
        "closed" &&
      !staff
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            "support_ticket_closed",
        },
        409,
      )
    }

    const author =
      await User.findById(
        mobileUser.id,
      )
        .select(
          "name",
        )
        .lean()

    const databaseSession =
      await mongoose
        .startSession()

    try {
      let createdResult:
        | {
            messageId: string
            createdAt: Date
            status: string
            customerUnread: boolean
            staffUnread: boolean
            lastMessageAt: Date
          }
        | null =
        null

      await databaseSession
        .withTransaction(
          async () => {
            const ticket =
              await SupportTicket
                .findOne({
                  _id:
                    new Types.ObjectId(
                      ticketId,
                    ),
                })
                .session(
                  databaseSession,
                )

            if (!ticket) {
              throw new Error(
                "support_ticket_not_found",
              )
            }


            if (
              ticket.status ===
                "closed" &&
              !staff
            ) {
              throw new Error(
                "support_ticket_closed",
              )
            }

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
                      mobileUser.id,

                    authorRole:
                      mobileUser.role,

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

            ticket.lastMessageAt =
              now

            ticket.lastMessageById =
              new Types.ObjectId(
                mobileUser.id,
              )

            if (
              !input.internalNote
            ) {

              ticket.resolvedAt =
                null

              ticket.closedAt =
                null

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
              }
            }

            await ticket.save({
              session:
                databaseSession,
            })

            createdResult = {
              messageId:
                message._id
                  .toString(),

              createdAt:
                message.createdAt,

              status:
                ticket.status,

              customerUnread:
                ticket.customerUnread,

              staffUnread:
                ticket.staffUnread,

              lastMessageAt:
                ticket.lastMessageAt,
            }
          },
        )

      if (!createdResult) {
        return jsonResponse(
          {
            success: false,
            error:
              "support_message_creation_failed",
          },
          500,
        )
      }

      await syncNotifications("support_ticket", ticketId)

      const result =
        createdResult as {
          messageId: string
          createdAt: Date
          status: string
          customerUnread: boolean
          staffUnread: boolean
          lastMessageAt: Date
        }

      return jsonResponse(
        {
          success: true,

          result: {
            message: {
              id:
                result.messageId,

              authorId:
                mobileUser.id,

              authorRole:
                mobileUser.role,

              authorName:
                author?.name ??
                "Unknown user",

              body:
                input.message,

              internalNote:
                input.internalNote,

              createdAt:
                result.createdAt
                  .toISOString(),

              ownMessage:
                true,
            },

            ticket: {
              id:
                ticketId,

              status:
                result.status,

              customerUnread:
                result.customerUnread,

              staffUnread:
                result.staffUnread,

              lastMessageAt:
                result.lastMessageAt
                  .toISOString(),
            },
          },
        },
        201,
      )
    } catch (error) {
      const errorCode =
        error instanceof Error
          ? error.message
          : "support_message_creation_failed"

      if (
        errorCode ===
          "support_ticket_not_found"
      ) {
        return jsonResponse(
          {
            success: false,
            error:
              errorCode,
          },
          404,
        )
      }

      if (
        errorCode ===
          "support_ticket_closed"
      ) {
        return jsonResponse(
          {
            success: false,
            error:
              errorCode,
          },
          409,
        )
      }

      console.error(
        "Mobile support message transaction failed:",
        error,
      )

      return jsonResponse(
        {
          success: false,
          error:
            "support_message_creation_failed",
        },
        500,
      )
    } finally {
      await databaseSession
        .endSession()
    }
  } catch (error) {
    console.error(
      "Mobile support message creation failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "support_message_creation_failed",
      },
      500,
    )
  }
}