// lib/commerce/reserveTickets.ts

import {
  randomUUID,
} from "crypto"
import mongoose, {
  Types,
} from "mongoose"

import {
  calculateOrderQuote,
} from "@/lib/commerce/calculateOrderQuote"
import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  synchronizeTicketTierPrice,
} from "@/lib/pricing/synchronizeTicketTierPrice"
import Event from "@/models/Event"
import InventoryReservation from "@/models/InventoryReservation"
import Order from "@/models/Order"
import Ticket from "@/models/Ticket"
import {
  getStageStates,
} from "@/lib/events/ticketStages"
import TicketTier from "@/models/TicketTier"
import { getPlatformFeeDefaults } from "./getPlatformFeeDefaults"
import User from "@/models/User"
import { areEventSalesOpen } from "@/lib/events/salesWindow"

const RESERVATION_MINUTES =
  35

const PLATFORM_EVENT_LIMIT =
  8

interface ReserveTicketsParams {
  customerId: string
  customerEmail: string
  ticketTierId: string
  quantity: number
  idempotencyKey: string
}

export class ReservationError extends Error {
  code: string
  status: number

  constructor(
    code: string,
    status: number,
  ) {
    super(code)

    this.name =
      "ReservationError"

    this.code = code
    this.status = status
  }
}

function createOrderNumber() {
  return `TT-${randomUUID()
    .replaceAll("-", "")
    .slice(0, 12)
    .toUpperCase()}`
}

export async function reserveTickets({
  customerId,
  customerEmail,
  ticketTierId,
  quantity,
  idempotencyKey,
}: ReserveTicketsParams) {
  if (
    !Types.ObjectId.isValid(
      customerId,
    ) ||
    !Types.ObjectId.isValid(
      ticketTierId,
    )
  ) {
    throw new ReservationError(
      "invalid_request",
      400,
    )
  }

  await dbConnect()

  const platformFeeDefaults =
    await getPlatformFeeDefaults()

  await synchronizeTicketTierPrice(
    ticketTierId,
  )

  const existingReservation =
    await InventoryReservation.findOne({
      customerId,
      idempotencyKey,
    }).lean()

  if (
    existingReservation?.orderId
  ) {
    const existingOrder =
      await Order.findById(
        existingReservation.orderId,
      ).lean()

    if (existingOrder) {
      return {
        orderId:
          existingOrder._id.toString(),

        orderNumber:
          existingOrder.orderNumber,

        reservationId:
          existingReservation._id.toString(),

        expiresAt:
          existingReservation.expiresAt,

        currency:
          existingOrder.currency,

        subtotal:
          existingOrder.subtotal,

        discountTotal:
          existingOrder.discountTotal,

        taxTotal:
          existingOrder.taxTotal,

        total:
          existingOrder.total,

        reused: true,
      }
    }
  }

  const databaseSession =
    await mongoose.startSession()

  try {
    let result:
      | {
        orderId: string
        orderNumber: string
        reservationId: string
        expiresAt: Date
        currency: string
        subtotal: number
        discountTotal: number
        taxTotal: number
        total: number
        reused: boolean
      }
      | undefined

    await databaseSession.withTransaction(
      async () => {
        const duplicate =
          await InventoryReservation.findOne(
            {
              customerId,
              idempotencyKey,
            },
          ).session(
            databaseSession,
          )

        if (
          duplicate?.orderId
        ) {
          const duplicateOrder =
            await Order.findById(
              duplicate.orderId,
            ).session(
              databaseSession,
            )

          if (duplicateOrder) {
            result = {
              orderId:
                duplicateOrder._id.toString(),

              orderNumber:
                duplicateOrder.orderNumber,

              reservationId:
                duplicate._id.toString(),

              expiresAt:
                duplicate.expiresAt,

              currency:
                duplicateOrder.currency,

              subtotal:
                duplicateOrder.subtotal,

              discountTotal:
                duplicateOrder.discountTotal,

              taxTotal:
                duplicateOrder.taxTotal,

              total:
                duplicateOrder.total,

              reused: true,
            }

            return
          }
        }

        const tier =
          await TicketTier.findById(
            ticketTierId,
          ).session(
            databaseSession,
          )

        if (
          !tier ||
          tier.status !== "active"
        ) {
          throw new ReservationError(
            "ticket_tier_unavailable",
            409,
          )
        }

        const event =
          await Event.findById(
            tier.eventId,
          ).session(
            databaseSession,
          )

        if (
          !event ||
          event.status !==
          "published"
        ) {
          throw new ReservationError(
            "event_unavailable",
            409,
          )
        }

        const promoter =
          await User.findById(
            tier.promoterId,
          )
            .select(
              [
                "customerServiceFeeRateBps",
                "platformCommissionRateBps",
              ].join(" "),
            )
            .session(
              databaseSession,
            )
            .lean()

        if (!promoter) {
          throw new ReservationError(
            "promoter_not_found",
            404,
          )
        }

        const customerServiceFeeRateBps =
          promoter
            .customerServiceFeeRateBps ??
          platformFeeDefaults
            .customerServiceFeeRateBps

        const platformCommissionRateBps =
          promoter
            .platformCommissionRateBps ??
          platformFeeDefaults
            .platformCommissionRateBps

        const now =
          new Date()

        // Sales may stay open after the start, until the event's sales end
        // (by default the event's end; Cantina item 2).
        if (
          !areEventSalesOpen(
            event,
            now,
          )
        ) {
          throw new ReservationError(
            "event_already_started",
            409,
          )
        }

        if (
          tier.salesStartAt &&
          tier.salesStartAt > now
        ) {
          throw new ReservationError(
            "ticket_sales_not_started",
            409,
          )
        }

        if (
          tier.salesEndAt &&
          tier.salesEndAt <= now
        ) {
          throw new ReservationError(
            "ticket_sales_ended",
            409,
          )
        }

        if (
          event.salesStartAt &&
          event.salesStartAt > now
        ) {
          throw new ReservationError(
            "ticket_sales_not_started",
            409,
          )
        }

        if (
          event.salesEndAt &&
          event.salesEndAt <= now
        ) {
          throw new ReservationError(
            "ticket_sales_ended",
            409,
          )
        }

        // Rising stages: only the stage on sale now can be bought.
        if (event.ticketStages) {
          const eventTiers =
            await TicketTier.find({
              eventId:
                event._id,
            })
              .select(
                "status totalQuantity soldQuantity reservedQuantity salesEndAt createdAt currentPrice",
              )
              .session(
                databaseSession,
              )
              .lean()

          const stage =
            getStageStates(
              eventTiers,
              true,
              now,
            ).get(
              tier._id.toString(),
            )

          if (stage?.locked) {
            throw new ReservationError(
              "ticket_stage_not_open",
              409,
            )
          }
        }

        if (
          quantity <
          tier.minimumPurchase ||
          quantity >
          tier.maximumPurchase
        ) {
          throw new ReservationError(
            "invalid_ticket_quantity",
            422,
          )
        }

        const [
          activeReservationResult,
          issuedTicketCount,
        ] = await Promise.all([
          InventoryReservation.aggregate<{
            total: number
          }>([
            {
              $match: {
                customerId:
                  new Types.ObjectId(
                    customerId,
                  ),

                eventId:
                  event._id,

                status: "active",

                expiresAt: {
                  $gt: now,
                },
              },
            },

            {
              $group: {
                _id: null,

                total: {
                  $sum:
                    "$quantity",
                },
              },
            },
          ]).session(
            databaseSession,
          ),

          Ticket.countDocuments({
            customerId:
              new Types.ObjectId(
                customerId,
              ),

            eventId:
              event._id,

            status: {
              $in: [
                "active",
                "used",
                "refund_pending",
                "disputed",
              ],
            },
          }).session(
            databaseSession,
          ),
        ])

        const currentlyReserved =
          activeReservationResult[
            0
          ]?.total ?? 0

        const customerEventTotal =
          currentlyReserved +
          issuedTicketCount +
          quantity

        const effectiveLimit =
          Math.min(
            PLATFORM_EVENT_LIMIT,
            tier.maximumPurchase,
          )

        if (
          customerEventTotal >
          effectiveLimit
        ) {
          throw new ReservationError(
            "customer_event_limit_reached",
            409,
          )
        }

        const availableQuantity =
          tier.totalQuantity -
          tier.soldQuantity -
          tier.reservedQuantity

        if (
          availableQuantity <
          quantity
        ) {
          throw new ReservationError(
            "insufficient_inventory",
            409,
          )
        }

        const tierVersion =
          tier.version

        const updatedTier =
          await TicketTier.findOneAndUpdate(
            {
              _id:
                tier._id,

              status: "active",

              version:
                tierVersion,

              $expr: {
                $gte: [
                  {
                    $subtract: [
                      "$totalQuantity",

                      {
                        $add: [
                          "$soldQuantity",
                          "$reservedQuantity",
                        ],
                      },
                    ],
                  },

                  quantity,
                ],
              },
            },

            {
              $inc: {
                reservedQuantity:
                  quantity,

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
          throw new ReservationError(
            "inventory_changed",
            409,
          )
        }

        const quote =
          calculateOrderQuote({
            unitPrice:
              tier.currentPrice,

            originalUnitPrice:
              tier.originalPrice,

            quantity,

            customerServiceFeeRateBps,

            platformCommissionRateBps,
          })

        const expiresAt =
          new Date(
            now.getTime() +
            RESERVATION_MINUTES *
            60 *
            1000,
          )

        const reservation =
          new InventoryReservation({
            customerId:
              new Types.ObjectId(
                customerId,
              ),

            promoterId:
              tier.promoterId,

            eventId:
              event._id,

            ticketTierId:
              tier._id,

            quantity,

            unitPrice:
              tier.currentPrice,

            originalUnitPrice:
              tier.originalPrice,

            currency:
              tier.currency,

            priceVersion:
              tierVersion,

            platformCommissionRateBps:
              quote
                .platformCommissionRateBps,

            status:
              "active",

            idempotencyKey,

            expiresAt,

            orderId:
              null,

            convertedAt:
              null,

            releasedAt:
              null,
          })

        await reservation.save({
          session:
            databaseSession,
        })

        const tierNameEs =
          tier.content?.es?.name ??
          tier.content?.en?.name ??
          "Ticket"

        const tierNameEn =
          tier.content?.en?.name ??
          null

        const order =
          new Order({
            orderNumber:
              createOrderNumber(),

            customerId:
              new Types.ObjectId(
                customerId,
              ),

            promoterId:
              tier.promoterId,

            eventId:
              event._id,

            items: [
              {
                reservationId:
                  reservation._id,

                ticketTierId:
                  tier._id,

                tierName: {
                  es:
                    tierNameEs,

                  en:
                    tierNameEn,
                },

                quantity,

                unitPrice:
                  tier.currentPrice,

                originalUnitPrice:
                  tier.originalPrice,

                subtotal:
                  quote.subtotal,

                customerServiceFeeRateBps:
                  quote
                    .customerServiceFeeRateBps,

                customerServiceFee:
                  quote
                    .customerServiceFee,

                platformCommissionRateBps:
                  quote
                    .platformCommissionRateBps,

                platformCommission:
                  quote.platformCommission,

                estimatedProcessingFee:
                  quote.estimatedProcessingFee,

                estimatedProviderNet:
                  quote.estimatedProviderNet,
              },
            ],

            currency:
              tier.currency,

            subtotal:
              quote.subtotal,

            customerServiceFeeRateBps:
              quote
                .customerServiceFeeRateBps,

            customerServiceFee:
              quote
                .customerServiceFee,

            discountTotal:
              quote.discountTotal,

            taxTotal:
              quote.taxTotal,

            total:
              quote.total,

            platformCommission:
              quote.platformCommission,

            processingFee:
              null,

            providerNet:
              null,

            refundedAmount:
              0,

            disputedAmount:
              0,

            status:
              "pending",

            stripeCheckoutSessionId:
              null,

            stripePaymentIntentId:
              null,

            stripeChargeId:
              null,

            customerEmail,

            expiresAt,

            paidAt:
              null,

            cancelledAt:
              null,

            refundedAt:
              null,
          })

        await order.save({
          session:
            databaseSession,
        })

        reservation.orderId =
          order._id

        await reservation.save({
          session:
            databaseSession,
        })

        result = {
          orderId:
            order._id.toString(),

          orderNumber:
            order.orderNumber,

          reservationId:
            reservation._id.toString(),

          expiresAt,

          currency:
            order.currency,

          subtotal:
            order.subtotal,

          discountTotal:
            order.discountTotal,

          taxTotal:
            order.taxTotal,

          total:
            order.total,

          reused: false,
        }
      },
    )

    if (!result) {
      throw new ReservationError(
        "reservation_failed",
        500,
      )
    }

    return result
  } finally {
    await databaseSession.endSession()
  }
}