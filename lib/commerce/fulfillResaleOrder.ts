import {
  randomBytes,
} from "crypto"

import mongoose, {
  Types,
} from "mongoose"

import type Stripe from "stripe"

import {
  calculateSettlementEligibility,
} from "@/lib/commerce/calculateSettlementEligibility"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  createTicketToken,
  hashTicketToken,
} from "@/lib/tickets/ticketToken"

import Event from "@/models/Event"
import ResaleListing from "@/models/ResaleListing"
import ResaleOrder from "@/models/ResaleOrder"
import ResellerPayout from "@/models/ResellerPayout"
import Ticket from "@/models/Ticket"
import { syncNotifications } from "@/lib/notifications/sync"
import { sendPushNotification } from "../notifications/sendPushNotification"

interface FulfillResaleOrderParams {
  checkoutSession:
  Stripe.Checkout.Session

  paymentIntent:
  Stripe.PaymentIntent

  charge:
  Stripe.Charge

  balanceTransaction:
  Stripe.BalanceTransaction
}

function createTicketPublicId() {
  return `TTK-${randomBytes(
    10,
  )
    .toString(
      "hex",
    )
    .toUpperCase()}`
}

export async function fulfillResaleOrder({
  checkoutSession,
  paymentIntent,
  charge,
  balanceTransaction,
}: FulfillResaleOrderParams) {
  const resaleOrderId =
    checkoutSession.metadata
      ?.resaleOrderId ??
    paymentIntent.metadata
      ?.resaleOrderId

  if (
    !resaleOrderId ||
    !Types.ObjectId.isValid(
      resaleOrderId,
    )
  ) {
    throw new Error(
      "Paid resale checkout has no valid resale order.",
    )
  }

  await dbConnect()

  const existingOrder =
    await ResaleOrder.findById(
      resaleOrderId,
    )
      .select(
        "_id status replacementTicketId",
      )
      .lean()

  if (!existingOrder) {
    throw new Error(
      "Paid resale order was not found.",
    )
  }

  if (
    existingOrder.status ===
    "paid"
  ) {
    return {
      resaleOrderId:
        existingOrder._id.toString(),

      replacementTicketId:
        existingOrder
          .replacementTicketId
          ?.toString() ??
        null,

      duplicate:
        true,
    }
  }

  const databaseSession =
    await mongoose.startSession()

  let saleNotification:
    | {
      sellerId:
      string

      eventTitle:
      string

      resaleOrderId:
      string
    }
    | null =
    null

  try {
    saleNotification =
      await databaseSession.withTransaction(
        async () => {
          const order =
            await ResaleOrder.findById(
              resaleOrderId,
            ).session(
              databaseSession,
            )

          if (!order) {
            throw new Error(
              "Paid resale order disappeared.",
            )
          }

          if (
            order.status ===
            "paid"
          ) {
            return null
          }

          if (
            ![
              "pending",
              "checkout_created",
              "processing",
            ].includes(
              order.status,
            )
          ) {
            throw new Error(
              "Paid resale order is not fulfillable.",
            )
          }

          if (
            charge.amount !==
            order.total
          ) {
            throw new Error(
              "Resale payment amount does not match the order.",
            )
          }

          if (
            charge.currency.toUpperCase() !==
            order.currency
          ) {
            throw new Error(
              "Resale payment currency does not match the order.",
            )
          }

          const listing =
            await ResaleListing.findOne({
              _id:
                order.listingId,

              resaleOrderId:
                order._id,

              status:
                "reserved",

              reservedBy:
                order.buyerId,
            }).session(
              databaseSession,
            )

          if (!listing) {
            throw new Error(
              "Reserved resale listing was not found.",
            )
          }

          const sourceTicket =
            await Ticket.findOne({
              _id:
                order.sourceTicketId,

              customerId:
                order.sellerId,

              status:
                "listed_for_resale",
            }).session(
              databaseSession,
            )

          if (!sourceTicket) {
            throw new Error(
              "Source resale ticket is no longer valid.",
            )
          }

          const event =
            await Event.findById(
              order.eventId,
            )
              .select(
                "startsAt endsAt content",
              )
              .session(
                databaseSession,
              )
              .lean()

          if (!event) {
            throw new Error(
              "Resale event was not found.",
            )
          }

          const latestTicket =
            await Ticket.findOne({
              orderId:
                sourceTicket.orderId,

              orderItemIndex:
                sourceTicket
                  .orderItemIndex,
            })
              .sort({
                ticketNumber:
                  -1,
              })
              .select(
                "ticketNumber",
              )
              .session(
                databaseSession,
              )
              .lean()

          const replacementPublicId =
            createTicketPublicId()

          const replacementRawToken =
            createTicketToken(
              replacementPublicId,
            )

          const replacementTicket =
            new Ticket({
              publicId:
                replacementPublicId,

              qrTokenHash:
                hashTicketToken(
                  replacementRawToken,
                ),

              orderId:
                sourceTicket.orderId,

              orderItemIndex:
                sourceTicket
                  .orderItemIndex,

              customerId:
                order.buyerId,

              promoterId:
                order.promoterId,

              eventId:
                order.eventId,

              ticketTierId:
                order.ticketTierId,

              previousTicketId:
                sourceTicket._id,

              replacementTicketId:
                null,

              resaleListingId:
                listing._id,

              resaleGeneration:
                sourceTicket
                  .resaleGeneration +
                1,

              acquisitionPrice:
                order.ticketPrice,

              acquisitionPaymentIntentId:
                paymentIntent.id,

              ticketNumber:
                (
                  latestTicket
                    ?.ticketNumber ??
                  sourceTicket
                    .ticketNumber
                ) +
                1,

              holderName:
                null,

              holderEmail:
                order.buyerEmail,

              status:
                "active",

              issuedAt:
                new Date(),

              checkedInAt:
                null,

              checkedInBy:
                null,

              refundedAt:
                null,

              resoldAt:
                null,

              cancelledAt:
                null,
            })

          await replacementTicket.save({
            session:
              databaseSession,
          })

          const resoldAt =
            new Date()

          const retiredTicket =
            await Ticket.findOneAndUpdate(
              {
                _id:
                  sourceTicket._id,

                customerId:
                  order.sellerId,

                status:
                  "listed_for_resale",
              },

              {
                $set: {
                  status:
                    "resold",

                  replacementTicketId:
                    replacementTicket._id,

                  resoldAt,
                },
              },

              {
                new:
                  true,

                session:
                  databaseSession,
              },
            )

          if (!retiredTicket) {
            throw new Error(
              "Source resale ticket changed during fulfilment.",
            )
          }

          // Recorded for reporting only. TicketTock pays Stripe's
          // processing fee out of its seller fee, so the seller
          // receives the listing price minus that fee and nothing else.
          const processingFee =
            balanceTransaction.fee

          const sellerProceeds =
            order.ticketPrice -
            order.resaleCommission

          if (
            sellerProceeds <= 0
          ) {
            throw new Error(
              "Resale commission exhausted seller proceeds.",
            )
          }

          const eventEndAt =
            event.endsAt ??
            event.startsAt

          const eligibleAt =
            calculateSettlementEligibility({
              eventEndAt,
            })

          const existingPayout =
            await ResellerPayout.findOne({
              resaleOrderId:
                order._id,
            }).session(
              databaseSession,
            )

          if (!existingPayout) {
            const payout =
              new ResellerPayout({
                resaleOrderId:
                  order._id,

                listingId:
                  listing._id,

                sourceTicketId:
                  sourceTicket._id,

                replacementTicketId:
                  replacementTicket._id,

                sellerId:
                  order.sellerId,

                buyerId:
                  order.buyerId,

                promoterId:
                  order.promoterId,

                eventId:
                  order.eventId,

                currency:
                  order.currency,

                resalePrice:
                  order.ticketPrice,

                resaleCommission:
                  order.resaleCommission,

                processingFee,

                amount:
                  sellerProceeds,

                sellerPaymentIntentId:
                  listing
                    .sellerPaymentIntentId,

                resalePaymentIntentId:
                  paymentIntent.id,

                stripeRefundId:
                  null,

                status:
                  "pending",

                idempotencyKey:
                  `reseller-payout:${order._id.toString()}`,

                eligibleAt,

                processingStartedAt:
                  null,

                paidAt:
                  null,

                cancelledAt:
                  null,

                failedAt:
                  null,

                failureReason:
                  null,
              })

            await payout.save({
              session:
                databaseSession,
            })
          }

          listing.status =
            "sold"

          listing.buyerId =
            order.buyerId

          listing.replacementTicketId =
            replacementTicket._id

          listing.soldAt =
            resoldAt

          listing.reservationId =
            null

          listing.reservedBy =
            null

          listing.reservationExpiresAt =
            null

          listing.processingFee =
            processingFee

          listing.sellerProceeds =
            sellerProceeds

          await listing.save({
            session:
              databaseSession,
          })

          order.status =
            "paid"

          order.replacementTicketId =
            replacementTicket._id

          order.processingFee =
            processingFee

          order.sellerProceeds =
            sellerProceeds

          order.stripeCheckoutSessionId =
            checkoutSession.id

          order.stripePaymentIntentId =
            paymentIntent.id

          order.stripeChargeId =
            charge.id

          order.stripeBalanceTransactionId =
            balanceTransaction.id

          order.paidAt =
            resoldAt

          await order.save({
            session:
              databaseSession,
          })

          const eventTitle =
            event.content?.en
              ?.title ??
            event.content?.es
              ?.title ??
            event.content?.pt
              ?.title ??
            "your event"

          return {
            sellerId:
              order.sellerId.toString(),

            eventTitle,

            resaleOrderId:
              order._id.toString(),
          }
        },
      )
  } finally {
    await databaseSession.endSession()
  }

  await syncNotifications("resale_sale", resaleOrderId)

  if (saleNotification) {
    await sendPushNotification({
      userId:
        saleNotification
          .sellerId,

      title:
        "Your resale ticket sold",

      body:
        `Your ticket for ${saleNotification.eventTitle} has sold. Your proceeds are being held until five days after the event.`,

      url:
        "/tickets?view=past",

      tag:
        `resale-sold:${saleNotification.resaleOrderId}`,

      openLabel:
        "View tickets",

      closeLabel:
        "Close",
    }).catch(
      (error) => {
        console.error(
          "Reseller sale notification failed:",
          error,
        )
      },
    )
  }

  const fulfilledOrder =
    await ResaleOrder.findById(
      resaleOrderId,
    )
      .select(
        "_id status replacementTicketId",
      )
      .lean()

  if (
    !fulfilledOrder ||
    fulfilledOrder.status !==
    "paid"
  ) {
    throw new Error(
      "Resale order was not fulfilled.",
    )
  }

  return {
    resaleOrderId:
      fulfilledOrder._id.toString(),

    replacementTicketId:
      fulfilledOrder
        .replacementTicketId
        ?.toString() ??
      null,

    duplicate:
      false,
  }
}