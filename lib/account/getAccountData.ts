import {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"

import ExternalResaleListing from "@/models/ExternalResaleListing"
import ExternalResaleOrder from "@/models/ExternalResaleOrder"

import BalanceRepayment from "@/models/BalanceRepayment"
import EarlyPayoutRequest from "@/models/EarlyPayoutRequest"
import EmailVerificationToken from "@/models/EmailVerificationToken"
import Event from "@/models/Event"
import InventoryReservation from "@/models/InventoryReservation"
import LedgerEntry from "@/models/LedgerEntry"
import MobileRefreshToken from "@/models/MobileRefreshToken"
import NativePushToken from "@/models/NativePushToken"
import Notification from "@/models/Notification"
import Order from "@/models/Order"
import PasswordResetToken from "@/models/PasswordResetToken"
import Payment from "@/models/Payment"
import PlatformSettings from "@/models/PlatformSettings"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import PromoterAccount from "@/models/PromoterAccount"
import PushSubscription from "@/models/PushSubscription"
import ResaleListing from "@/models/ResaleListing"
import ResaleOrder from "@/models/ResaleOrder"
import ResellerPayout from "@/models/ResellerPayout"
import Settlement from "@/models/Settlement"
import StripeDispute from "@/models/StripeDispute"
import SupportMessage from "@/models/SupportMessage"
import SupportTicket from "@/models/SupportTicket"
import Ticket from "@/models/Ticket"
import TicketRefund from "@/models/TicketRefund"
import TicketTier from "@/models/TicketTier"
import User from "@/models/User"
import Venue from "@/models/Venue"

export async function getAccountData(
  userId: string,
) {
  if (
    !Types.ObjectId.isValid(
      userId,
    )
  ) {
    return null
  }

  await dbConnect()

  const id =
    new Types.ObjectId(
      userId,
    )

  const [
    user,
    externalResaleListings,
    externalResaleOrders,
    balanceRepayments,
    earlyPayoutRequests,
    emailVerificationTokens,
    events,
    inventoryReservations,
    ledgerEntries,
    mobileRefreshTokens,
    nativePushTokens,
    notifications,
    orders,
    passwordResetTokens,
    payments,
    platformSettingsChanges,
    priceDropSchedules,
    promoterAccounts,
    pushSubscriptions,
    resaleListings,
    resaleOrders,
    resellerPayouts,
    settlements,
    stripeDisputes,
    supportTickets,
    tickets,
    ticketRefunds,
    ticketTiers,
    venues,
  ] =
    await Promise.all([
      User.findById(
        id,
      )
        .select(
          "-passwordHash",
        )
        .lean(),

      ExternalResaleListing.find({ sellerId: id }).lean(),
      ExternalResaleOrder.find({ $or: [{ buyerId: id }, { sellerId: id }] }).lean(),

      BalanceRepayment.find({
        promoterId:
          id,
      }).lean(),

      EarlyPayoutRequest.find({
        $or: [
          {
            promoterId:
              id,
          },
          {
            reviewedBy:
              id,
          },
        ],
      }).lean(),

      EmailVerificationToken.find({
        userId:
          id,
      })
        .select(
          "-tokenHash",
        )
        .lean(),

      Event.find({
        $or: [
          {
            promoterId:
              id,
          },
          {
            reviewedBy:
              id,
          },
        ],
      }).lean(),

      InventoryReservation.find({
        $or: [
          {
            customerId:
              id,
          },
          {
            promoterId:
              id,
          },
        ],
      }).lean(),

      LedgerEntry.find({
        promoterId:
          id,
      }).lean(),

      MobileRefreshToken.find({
        userId:
          id,
      })
        .select(
          "-tokenHash -replacedByTokenHash",
        )
        .lean(),

      NativePushToken.find({
        userId:
          id,
      })
        .select(
          "-expoPushToken",
        )
        .lean(),

      Notification.find({
        userId:
          id,
      }).lean(),

      Order.find({
        $or: [
          {
            customerId:
              id,
          },
          {
            promoterId:
              id,
          },
        ],
      }).lean(),

      PasswordResetToken.find({
        userId:
          id,
      })
        .select(
          "-tokenHash",
        )
        .lean(),

      Payment.find({
        $or: [
          {
            customerId:
              id,
          },
          {
            promoterId:
              id,
          },
        ],
      }).lean(),

      PlatformSettings.find({
        updatedBy:
          id,
      }).lean(),

      PriceDropSchedule.find({
        promoterId:
          id,
      }).lean(),

      PromoterAccount.find({
        promoterId:
          id,
      }).lean(),

      PushSubscription.find({
        userId:
          id,
      })
        .select(
          "-endpoint -keys",
        )
        .lean(),

      ResaleListing.find({
        $or: [
          {
            sellerId:
              id,
          },
          {
            buyerId:
              id,
          },
          {
            promoterId:
              id,
          },
          {
            reservedBy:
              id,
          },
        ],
      }).lean(),

      ResaleOrder.find({
        $or: [
          {
            sellerId:
              id,
          },
          {
            buyerId:
              id,
          },
          {
            promoterId:
              id,
          },
        ],
      }).lean(),

      ResellerPayout.find({
        $or: [
          {
            sellerId:
              id,
          },
          {
            buyerId:
              id,
          },
          {
            promoterId:
              id,
          },
        ],
      }).lean(),

      Settlement.find({
        promoterId:
          id,
      }).lean(),

      StripeDispute.find({
        $or: [
          {
            customerId:
              id,
          },
          {
            promoterId:
              id,
          },
        ],
      }).lean(),

      SupportTicket.find({
        $or: [
          {
            createdById:
              id,
          },
          {
            assignedToId:
              id,
          },
          {
            lastMessageById:
              id,
          },
        ],
      }).lean(),

      Ticket.find({
        $or: [
          {
            customerId:
              id,
          },
          {
            promoterId:
              id,
          },
          {
            checkedInBy:
              id,
          },
        ],
      })
        .select(
          "-qrTokenHash",
        )
        .lean(),

      TicketRefund.find({
        $or: [
          {
            customerId:
              id,
          },
          {
            promoterId:
              id,
          },
          {
            reviewedBy:
              id,
          },
        ],
      }).lean(),

      TicketTier.find({
        promoterId:
          id,
      }).lean(),

      Venue.find({
        promoterId:
          id,
      }).lean(),
    ])

  if (!user) {
    return null
  }

  const supportTicketIds =
    supportTickets.map(
      ticket =>
        ticket._id,
    )

  const supportMessageQuery =
    supportTicketIds.length >
      0
      ? {
          $or: [
            {
              authorId:
                id,
            },
            {
              ticketId: {
                $in:
                  supportTicketIds,
              },
            },
          ],
        }
      : {
          authorId:
            id,
        }

  const supportMessages =
    await SupportMessage.find(
      supportMessageQuery,
    ).lean()

  return {
    generatedAt:
      new Date()
        .toISOString(),

    user,

    externalResaleListings,
    externalResaleOrders,
    balanceRepayments,
    earlyPayoutRequests,
    emailVerificationTokens,
    events,
    inventoryReservations,
    ledgerEntries,
    mobileRefreshTokens,
    nativePushTokens,
    notifications,
    orders,
    passwordResetTokens,
    payments,
    platformSettingsChanges,
    priceDropSchedules,
    promoterAccounts,
    pushSubscriptions,
    resaleListings,
    resaleOrders,
    resellerPayouts,
    settlements,
    stripeDisputes,
    supportTickets,
    supportMessages,
    tickets,
    ticketRefunds,
    ticketTiers,
    venues,
  }
}