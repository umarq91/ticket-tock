// lib/commerce/fulfillPaidOrder.ts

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
import InventoryReservation from "@/models/InventoryReservation"
import LedgerEntry from "@/models/LedgerEntry"
import Order from "@/models/Order"
import Payment from "@/models/Payment"
import Ticket from "@/models/Ticket"
import TicketTier from "@/models/TicketTier"
import TockCreditSpend from "@/models/TockCreditSpend"
import User from "@/models/User"
import { markTockCreditSpent } from "@/lib/pricing/tockCreditSpending"
import { syncNotifications } from "@/lib/notifications/sync"
import { sendPushNotification } from "../notifications/sendPushNotification"

function getStripeId(
  value:
    | string
    | {
      id: string
    }
    | null,
) {
  if (!value) {
    return null
  }

  return typeof value ===
    "string"
    ? value
    : value.id
}

function createTicketPublicId() {
  return `TTK-${randomBytes(
    10,
  )
    .toString("hex")
    .toUpperCase()}`
}

interface StripePaidParams {
  checkoutSession:
  Stripe.Checkout.Session

  paymentIntent:
  Stripe.PaymentIntent

  charge:
  Stripe.Charge

  balanceTransaction:
  Stripe.BalanceTransaction

  creditOnlyOrderId?: undefined
}

// Paid in full with TockCredit: no Stripe payment at all.
interface CreditOnlyParams {
  creditOnlyOrderId: string

  checkoutSession?: undefined
  paymentIntent?: undefined
  charge?: undefined
  balanceTransaction?: undefined
}

type FulfillPaidOrderParams =
  | StripePaidParams
  | CreditOnlyParams

export async function fulfillPaidOrder(
  params: FulfillPaidOrderParams,
) {
  const stripePaid =
    params.creditOnlyOrderId === undefined
      ? params
      : null

  const orderId =
    stripePaid
      ? stripePaid.checkoutSession.metadata
        ?.orderId ??
      stripePaid.paymentIntent.metadata
        ?.orderId
      : params.creditOnlyOrderId

  if (
    !orderId ||
    !Types.ObjectId.isValid(
      orderId,
    )
  ) {
    throw new Error(
      "Stripe payment is missing a valid order ID.",
    )
  }

  await dbConnect()

  const databaseSession =
    await mongoose.startSession()

  let saleNotification:
    | {
      promoterId:
      string

      quantity:
      number

      eventTitle:
      string

      orderId:
      string
    }
    | null =
    null

  try {
    saleNotification =
      await databaseSession.withTransaction(
        async () => {
          const order =
            await Order.findById(
              orderId,
            ).session(
              databaseSession,
            )

          if (!order) {
            throw new Error(
              "Paid order not found.",
            )
          }

          if (
            order.status ===
            "paid"
          ) {
            return null
          }

          const creditApplied =
            order.tockCreditApplied ?? 0

          if (creditApplied > 0) {
            const spend =
              await TockCreditSpend.findOne({
                orderId:
                  order._id,
              }).session(
                databaseSession,
              )

            if (
              !spend ||
              spend.status === "released" ||
              spend.amount !== creditApplied
            ) {
              throw new Error(
                "TockCredit held on the order is missing.",
              )
            }
          }

          if (stripePaid) {
            if (
              stripePaid.checkoutSession.payment_status !==
              "paid" &&
              stripePaid.paymentIntent.status !==
              "succeeded"
            ) {
              throw new Error(
                "Stripe payment is not marked as paid.",
              )
            }

            if (
              stripePaid.checkoutSession.amount_total !==
              order.total - creditApplied
            ) {
              throw new Error(
                "Stripe total does not match the order total.",
              )
            }

            if (
              stripePaid.checkoutSession.currency?.toUpperCase() !==
              order.currency
            ) {
              throw new Error(
                "Stripe currency does not match the order currency.",
              )
            }
          } else if (
            creditApplied !== order.total
          ) {
            throw new Error(
              "TockCredit does not cover the order total.",
            )
          }

          // Tickets need a payment reference: the card's, or the credit's.
          const paymentReference =
            stripePaid
              ? stripePaid.paymentIntent.id
              : `tockcredit_${order._id.toString()}`

          const chargeId: string | null =
            stripePaid
              ? stripePaid.charge.id
              : null

          const payment =
            await Payment.findOne({
              orderId:
                order._id,
            }).session(
              databaseSession,
            )

          if (!payment) {
            throw new Error(
              "Payment record not found.",
            )
          }

          const reservations =
            await InventoryReservation.find({
              orderId:
                order._id,
            }).session(
              databaseSession,
            )

          if (
            reservations.length !==
            order.items.length
          ) {
            throw new Error(
              "Order reservations are incomplete.",
            )
          }

          for (
            const reservation of
            reservations
          ) {
            if (
              reservation.status ===
              "converted"
            ) {
              continue
            }

            if (
              reservation.status !==
              "active"
            ) {
              throw new Error(
                "Paid inventory reservation has already been released.",
              )
            }

            const updatedTier =
              await TicketTier.findOneAndUpdate(
                {
                  _id:
                    reservation.ticketTierId,

                  reservedQuantity: {
                    $gte:
                      reservation.quantity,
                  },
                },

                {
                  $inc: {
                    reservedQuantity:
                      -reservation.quantity,

                    soldQuantity:
                      reservation.quantity,

                    version: 1,
                  },
                },

                {
                  new: true,
                  session:
                    databaseSession,
                },
              )

            if (!updatedTier) {
              throw new Error(
                "Reserved inventory could not be converted.",
              )
            }

            reservation.status =
              "converted"

            reservation.convertedAt =
              new Date()

            await reservation.save({
              session:
                databaseSession,
            })

            const available =
              updatedTier.totalQuantity -
              updatedTier.soldQuantity -
              updatedTier.reservedQuantity

            if (available <= 0) {
              updatedTier.status =
                "sold_out"

              await updatedTier.save({
                session:
                  databaseSession,
              })
            }
          }

          const existingTickets =
            await Ticket.countDocuments({
              orderId:
                order._id,
            }).session(
              databaseSession,
            )

          if (
            existingTickets === 0
          ) {
            const ticketDocuments = []

            for (
              let itemIndex = 0;
              itemIndex < order.items.length;
              itemIndex += 1
            ) {
              const item =
                order.items[
                itemIndex
                ]

              for (
                let ticketIndex = 0;
                ticketIndex < item.quantity;
                ticketIndex += 1
              ) {
                const publicId =
                  createTicketPublicId()

                const rawToken =
                  createTicketToken(
                    publicId,
                  )

                ticketDocuments.push({
                  publicId,

                  qrTokenHash:
                    hashTicketToken(
                      rawToken,
                    ),

                  orderId:
                    order._id,

                  orderItemIndex:
                    itemIndex,

                  customerId:
                    order.customerId,

                  promoterId:
                    order.promoterId,

                  eventId:
                    order.eventId,

                  ticketTierId:
                    item.ticketTierId,

                  previousTicketId:
                    null,

                  replacementTicketId:
                    null,

                  resaleListingId:
                    null,

                  resaleGeneration:
                    0,

                  acquisitionPrice:
                    item.unitPrice,

                  acquisitionPaymentIntentId:
                    paymentReference,

                  ticketNumber:
                    ticketIndex +
                    1,

                  holderName:
                    null,

                  holderEmail:
                    order.customerEmail,

                  status:
                    "active",

                  issuedAt:
                    new Date(),

                  resoldAt:
                    null,
                })
              }
            }

            await Ticket.insertMany(
              ticketDocuments,
              {
                session:
                  databaseSession,
              },
            )
          }

          const paidAt =
            new Date()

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

          if (!event) {
            throw new Error(
              "Paid event not found.",
            )
          }

          const eventEndAt =
            event.endsAt ??
            event.startsAt

          const processingFee =
            stripePaid
              ? stripePaid.balanceTransaction.fee
              : 0

          const providerNet =
            order.subtotal -
            order.platformCommission -
            processingFee -
            order.taxTotal

          const availableAt =
            calculateSettlementEligibility({
              eventEndAt,
            })

          const commissionRateBps =
            order.subtotal > 0
              ? Math.round(
                (
                  order.platformCommission /
                  order.subtotal
                ) *
                10000,
              )
              : order.items[0]
                ?.platformCommissionRateBps ??
              0

          const commissionPercentage =
            commissionRateBps /
            100

          const commissionRates =
            [
              ...new Set(
                order.items.map(
                  (item) =>
                    item
                      .platformCommissionRateBps,
                ),
              ),
            ].join(",")

          const ledgerEntries = [
            {
              promoterId:
                order.promoterId,

              orderId:
                order._id,

              paymentId:
                payment._id,

              eventId:
                order.eventId,

              type:
                "ticket_sale",

              amount:
                order.subtotal,

              currency:
                order.currency,

              status:
                "pending",

              descriptionCode:
                "ticket_sale",

              idempotencyKey:
                `order:${order._id}:ticket_sale`,

              availableAt,

              heldUntil:
                availableAt,

              stripeObjectId:
                chargeId,

              metadata: {
                quantity:
                  order.items.reduce(
                    (
                      total,
                      item,
                    ) =>
                      total +
                      item.quantity,
                    0,
                  ),
              },
            },

            {
              promoterId:
                order.promoterId,

              orderId:
                order._id,

              paymentId:
                payment._id,

              eventId:
                order.eventId,

              type:
                "platform_commission",

              amount:
                -order.platformCommission,

              currency:
                order.currency,

              status:
                "pending",

              descriptionCode:
                "platform_commission",

              idempotencyKey:
                `order:${order._id}:platform_commission`,

              availableAt,

              heldUntil:
                availableAt,

              stripeObjectId:
                chargeId,

              metadata: {
                percentage:
                  commissionPercentage,

                rateBps:
                  commissionRateBps,

                itemRateBps:
                  commissionRates,

                source:
                  "order_item_snapshot",
              },
            },

            {
              promoterId:
                order.promoterId,

              orderId:
                order._id,

              paymentId:
                payment._id,

              eventId:
                order.eventId,

              type:
                "processing_fee",

              amount:
                -processingFee,

              currency:
                order.currency,

              status:
                "pending",

              descriptionCode:
                "processing_fee",

              idempotencyKey:
                `order:${order._id}:processing_fee`,

              availableAt,

              heldUntil:
                availableAt,

              stripeObjectId:
                stripePaid
                  ? stripePaid.balanceTransaction.id
                  : null,

              metadata: {},
            },
          ]

          if (
            order.taxTotal > 0
          ) {
            ledgerEntries.push({
              promoterId:
                order.promoterId,

              orderId:
                order._id,

              paymentId:
                payment._id,

              eventId:
                order.eventId,

              type: "tax",

              amount:
                -order.taxTotal,

              currency:
                order.currency,

              status:
                "pending",

              descriptionCode:
                "tax",

              idempotencyKey:
                `order:${order._id}:tax`,

              availableAt,

              heldUntil:
                availableAt,

              stripeObjectId:
                chargeId,

              metadata: {},
            })
          }

          for (
            const entry of
            ledgerEntries
          ) {
            await LedgerEntry.updateOne(
              {
                idempotencyKey:
                  entry.idempotencyKey,
              },

              {
                $setOnInsert:
                  entry,
              },

              {
                upsert: true,
                session:
                  databaseSession,
              },
            )
          }

          payment.status =
            "succeeded"

          payment.amountCaptured =
            stripePaid
              ? stripePaid.charge.amount
              : 0

          payment.stripeFee =
            processingFee

          payment.stripeNet =
            stripePaid
              ? stripePaid.balanceTransaction.net
              : 0

          payment.stripePaymentIntentId =
            stripePaid
              ? stripePaid.paymentIntent.id
              : null

          payment.stripeChargeId =
            chargeId

          payment.stripeBalanceTransactionId =
            stripePaid
              ? stripePaid.balanceTransaction.id
              : null

          payment.stripeReceiptUrl =
            stripePaid
              ? stripePaid.charge.receipt_url
              : null

          payment.stripeInvoiceId =
            stripePaid
              ? getStripeId(
                stripePaid.checkoutSession.invoice,
              )
              : null

          payment.capturedAt =
            paidAt

          await payment.save({
            session:
              databaseSession,
          })

          order.status = "paid"

          order.stripePaymentIntentId =
            stripePaid
              ? stripePaid.paymentIntent.id
              : null

          order.stripeChargeId =
            chargeId

          order.processingFee =
            processingFee

          order.providerNet =
            providerNet

          order.paidAt =
            paidAt

          await order.save({
            session:
              databaseSession,
          })

          if (creditApplied > 0) {
            await markTockCreditSpent(
              order._id,
              databaseSession,
            )
          }

          const stripeCustomerId =
            stripePaid
              ? getStripeId(
                stripePaid.checkoutSession.customer,
              )
              : null

          if (stripeCustomerId) {
            await User.updateOne(
              {
                _id:
                  order.customerId,

                stripeCustomerId:
                  null,
              },

              {
                $set: {
                  stripeCustomerId,
                },
              },

              {
                session:
                  databaseSession,
              },
            )
          }

          const quantity =
            order.items.reduce(
              (
                total,
                item,
              ) =>
                total +
                item.quantity,
              0,
            )

          const eventTitle =
            event.content?.en
              ?.title ??
            event.content?.es
              ?.title ??
            event.content?.pt
              ?.title ??
            "your event"

          return {
            promoterId:
              order.promoterId.toString(),

            quantity,

            eventTitle,

            orderId:
              order._id.toString(),
          }
        },
      )
  } finally {
    await databaseSession.endSession()
  }

  await syncNotifications("ticket_order", orderId)

  if (saleNotification) {
    await sendPushNotification({
      userId:
        saleNotification
          .promoterId,

      title:
        saleNotification
          .quantity === 1
          ? "You sold a ticket"
          : `You sold ${saleNotification.quantity} tickets`,

      body:
        `${saleNotification.quantity} ${saleNotification
          .quantity === 1
          ? "ticket was"
          : "tickets were"
        } sold for ${saleNotification.eventTitle}.`,

      url:
        "/dashboard/finance",

      tag:
        `ticket-sale:${saleNotification.orderId}`,

      openLabel:
        "View sale",

      closeLabel:
        "Close",
    }).catch(
      (error) => {
        console.error(
          "Promoter sale notification failed:",
          error,
        )
      },
    )
  }
}