import {
  Types,
} from "mongoose"

import {
  z,
} from "zod"

import {
  auth,
} from "@/auth"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import EmailVerificationToken from "@/models/EmailVerificationToken"
import MobileRefreshToken from "@/models/MobileRefreshToken"
import NativePushToken from "@/models/NativePushToken"
import Notification from "@/models/Notification"
import Order from "@/models/Order"
import PasswordResetToken from "@/models/PasswordResetToken"
import PlatformSettings from "@/models/PlatformSettings"
import PromoterAccount from "@/models/PromoterAccount"
import PushSubscription from "@/models/PushSubscription"
import ResaleOrder from "@/models/ResaleOrder"
import SupportMessage from "@/models/SupportMessage"
import SupportTicket from "@/models/SupportTicket"
import Ticket from "@/models/Ticket"
import TicketRefund from "@/models/TicketRefund"
import EarlyPayoutRequest from "@/models/EarlyPayoutRequest"
import Event from "@/models/Event"
import User from "@/models/User"

export const runtime =
  "nodejs"

export const dynamic =
  "force-dynamic"

const deleteSchema =
  z.object({
    confirmation:
      z.literal(
        "DELETE",
      ),
  })

export async function DELETE(
  request: Request,
) {
  const authorization =
    request.headers.get(
      "authorization",
    ) ?? ""

  const mobileUser =
    authorization
      .toLowerCase()
      .startsWith(
        "bearer ",
      )
      ? await requireMobileUser(
        request,
      )
      : null

  const session =
    mobileUser
      ? null
      : await auth()

  const authenticatedUserId =
    mobileUser?.id ??
    session?.user?.id

  if (!authenticatedUserId) {
    return Response.json(
      {
        success:
          false,

        message:
          "Authentication required.",
      },
      {
        status:
          401,
      },
    )
  }

  let body:
    unknown

  try {
    body =
      await request.json()
  } catch {
    return Response.json(
      {
        success:
          false,
        message:
          "Invalid request.",
      },
      {
        status:
          400,
      },
    )
  }

  const parsed =
    deleteSchema.safeParse(
      body,
    )

  if (!parsed.success) {
    return Response.json(
      {
        success:
          false,
        message:
          'Type "DELETE" to confirm account deletion.',
      },
      {
        status:
          400,
      },
    )
  }

  if (
    !Types.ObjectId.isValid(
      authenticatedUserId,
    )
  ) {
    return Response.json(
      {
        success:
          false,
        message:
          "Invalid account.",
      },
      {
        status:
          400,
      },
    )
  }

  await dbConnect()

  const userId =
    new Types.ObjectId(
      authenticatedUserId,
    )

  const user =
    await User.findById(
      userId,
    )
      .select(
        "email role appleId googleId stripeCustomerId",
      )
      .lean()

  if (!user) {
    return Response.json(
      {
        success:
          false,
        message:
          "Account not found.",
      },
      {
        status:
          404,
      },
    )
  }

  const deletedEmail =
    `deleted-${userId.toString()}@deleted.invalid`

  const ownedSupportTickets =
    await SupportTicket.find({
      createdById:
        userId,
    })
      .select(
        "_id",
      )
      .lean()

  const supportTicketIds =
    ownedSupportTickets.map(
      ticket =>
        ticket._id,
    )

  if (
    supportTicketIds.length >
    0
  ) {
    await SupportMessage.deleteMany({
      ticketId: {
        $in:
          supportTicketIds,
      },
    })
  }

  await Promise.all([
    EmailVerificationToken.deleteMany({
      userId,
    }),

    PasswordResetToken.deleteMany({
      userId,
    }),

    MobileRefreshToken.deleteMany({
      userId,
    }),

    NativePushToken.deleteMany({
      userId,
    }),

    Notification.deleteMany({
      userId,
    }),

    PushSubscription.deleteMany({
      userId,
    }),

    PromoterAccount.deleteMany({
      promoterId:
        userId,
    }),

    SupportMessage.deleteMany({
      authorId:
        userId,
    }),

    SupportTicket.deleteMany({
      createdById:
        userId,
    }),
  ])


  await Promise.all([
    Order.updateMany(
      {
        customerId:
          userId,
      },
      {
        $set: {
          customerEmail:
            deletedEmail,
        },
      },
    ),

    ResaleOrder.updateMany(
      {
        buyerId:
          userId,
      },
      {
        $set: {
          buyerEmail:
            deletedEmail,
        },
      },
    ),

    Ticket.updateMany(
      {
        customerId:
          userId,
      },
      {
        $set: {
          holderName:
            null,

          holderEmail:
            null,
        },
      },
    ),
  ])

  await Promise.all([
    PlatformSettings.updateMany(
      {
        updatedBy:
          userId,
      },
      {
        $set: {
          updatedBy:
            null,
        },
      },
    ),

    EarlyPayoutRequest.updateMany(
      {
        reviewedBy:
          userId,
      },
      {
        $set: {
          reviewedBy:
            null,
        },
      },
    ),

    Event.updateMany(
      {
        reviewedBy:
          userId,
      },
      {
        $set: {
          reviewedBy:
            null,
        },
      },
    ),

    TicketRefund.updateMany(
      {
        reviewedBy:
          userId,
      },
      {
        $set: {
          reviewedBy:
            null,
        },
      },
    ),

    Ticket.updateMany(
      {
        checkedInBy:
          userId,
      },
      {
        $set: {
          checkedInBy:
            null,
        },
      },
    ),

    SupportTicket.updateMany(
      {
        assignedToId:
          userId,
      },
      {
        $set: {
          assignedToId:
            null,
        },
      },
    ),
  ])

  await User.deleteOne({
    _id:
      userId,
  })

  return Response.json({
    success:
      true,

    message:
      "Your Ticket-Tock account has been permanently deleted.",
  })
}