import {
  randomUUID,
} from "crypto"

import mongoose, {
  Types,
} from "mongoose"

import {
  NextResponse,
} from "next/server"

import {
  z,
} from "zod"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import Event from "@/models/Event"
import {
  RESALE_ENABLED,
} from "@/lib/features"
import {
  RESALE_EVENT_FIELDS,
  isEventOpenForResale,
} from "@/lib/commerce/resaleRules"
import ResaleListing from "@/models/ResaleListing"
import ResaleOrder from "@/models/ResaleOrder"
import User from "@/models/User"

const RESERVATION_MINUTES =
  35

interface RouteProps {
  params: Promise<{
    listingId: string
  }>
}

const reservationSchema =
  z.object({
    idempotencyKey:
      z.string()
        .trim()
        .min(16)
        .max(200),
  })

function createOrderNumber() {
  return `RS-${randomUUID()
    .replaceAll(
      "-",
      "",
    )
    .slice(
      0,
      12,
    )
    .toUpperCase()}`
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

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function POST(
  request: Request,
  {
    params,
  }: RouteProps,
) {
  if (!RESALE_ENABLED) {
    return jsonResponse(
      {
        success: false,
        error:
          "resale_unavailable",
      },
      404,
    )
  }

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
    listingId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      listingId,
    )
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_listing_id",
      },
      400,
    )
  }

  let body: unknown

  try {
    body =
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
    reservationSchema.safeParse(
      body,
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

  try {
    await dbConnect()

    const buyer =
      await User.findById(
        mobileUser.id,
      )
        .select(
          "_id email accountStatus",
        )
        .lean()

    if (
      !buyer?.email ||
      buyer.accountStatus !==
        "active"
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            "buyer_not_found",
        },
        404,
      )
    }

    const orderIdempotencyKey =
      `resale-order:${validation.data.idempotencyKey}`

    const existingOrder =
      await ResaleOrder.findOne({
        idempotencyKey:
          orderIdempotencyKey,

        buyerId:
          buyer._id,
      })
        .select(
          "_id status expiresAt",
        )
        .lean()

    if (existingOrder) {
      return jsonResponse({
        success: true,

        data: {
          resaleOrderId:
            existingOrder
              ._id.toString(),

          status:
            existingOrder.status,

          expiresAt:
            existingOrder
              .expiresAt
              .toISOString(),

          duplicate: true,
        },
      })
    }

    const now =
      new Date()

    const expiresAt =
      new Date(
        now.getTime() +
        RESERVATION_MINUTES *
        60 *
        1000,
      )

    const reservationId =
      randomUUID()

    const databaseSession =
      await mongoose
        .startSession()

    try {
      let resaleOrderId:
        | string
        | null =
        null

      await databaseSession
        .withTransaction(
          async () => {
            const listing =
              await ResaleListing
                .findById(
                  listingId,
                )
                .session(
                  databaseSession,
                )

            if (!listing) {
              throw new Error(
                "resale_listing_not_found",
              )
            }

            if (
              listing.sellerId
                .toString() ===
              buyer._id
                .toString()
            ) {
              throw new Error(
                "seller_cannot_buy_own_listing",
              )
            }

            if (
              listing.status ===
                "reserved" &&
              listing
                .reservationExpiresAt &&
              listing
                .reservationExpiresAt <=
                now
            ) {
              if (
                listing
                  .resaleOrderId
              ) {
                await ResaleOrder
                  .updateOne(
                    {
                      _id:
                        listing
                          .resaleOrderId,

                      status: {
                        $in: [
                          "pending",
                          "checkout_created",
                        ],
                      },
                    },

                    {
                      $set: {
                        status:
                          "expired",

                        cancelledAt:
                          now,
                      },
                    },

                    {
                      session:
                        databaseSession,
                    },
                  )
              }

              listing.status =
                "active"

              listing.reservationId =
                null

              listing.reservedBy =
                null

              listing.reservationExpiresAt =
                null

              listing.resaleOrderId =
                null
            }

            if (
              listing.status !==
              "active"
            ) {
              throw new Error(
                "resale_listing_unavailable",
              )
            }

            const event =
              await Event.findById(
                listing.eventId,
              )
                .select(
                  RESALE_EVENT_FIELDS,
                )
                .session(
                  databaseSession,
                )
                .lean()

            if (
              !isEventOpenForResale(
                event,
                now,
              )
            ) {
              throw new Error(
                "event_not_resellable",
              )
            }

            const ticketPrice =
              listing.currentPrice

            const resaleCommission =
              Math.round(
                ticketPrice *
                (
                  listing
                    .resaleCommissionRateBps /
                  10000
                ),
              )

            const customerServiceFee =
              Math.round(
                ticketPrice *
                (
                  listing
                    .customerServiceFeeRateBps /
                  10000
                ),
              )

            const estimatedProcessingFee =
              listing
                .estimatedProcessingFee

            const estimatedSellerProceeds =
              ticketPrice -
              resaleCommission -
              estimatedProcessingFee

            if (
              estimatedSellerProceeds <=
              0
            ) {
              throw new Error(
                "resale_price_too_low",
              )
            }

            const resaleOrder =
              new ResaleOrder({
                orderNumber:
                  createOrderNumber(),

                idempotencyKey:
                  orderIdempotencyKey,

                listingId:
                  listing._id,

                sourceTicketId:
                  listing.ticketId,

                replacementTicketId:
                  null,

                sellerId:
                  listing.sellerId,

                buyerId:
                  buyer._id,

                promoterId:
                  listing.promoterId,

                eventId:
                  listing.eventId,

                ticketTierId:
                  listing.ticketTierId,

                currency:
                  listing.currency,

                ticketPrice,

                customerServiceFeeRateBps:
                  listing
                    .customerServiceFeeRateBps,

                customerServiceFee,

                resaleCommissionRateBps:
                  listing
                    .resaleCommissionRateBps,

                resaleCommission,

                estimatedProcessingFee,

                processingFee:
                  null,

                estimatedSellerProceeds,

                sellerProceeds:
                  null,

                total:
                  ticketPrice +
                  customerServiceFee,

                refundedAmount: 0,

                disputedAmount: 0,

                status:
                  "pending",

                stripeCheckoutSessionId:
                  null,

                stripePaymentIntentId:
                  null,

                stripeChargeId:
                  null,

                stripeBalanceTransactionId:
                  null,

                buyerEmail:
                  buyer.email,

                expiresAt,

                paidAt:
                  null,

                cancelledAt:
                  null,

                refundedAt:
                  null,
              })

            await resaleOrder.save({
              session:
                databaseSession,
            })

            listing.status =
              "reserved"

            listing.reservationId =
              reservationId

            listing.reservedBy =
              buyer._id

            listing.reservationExpiresAt =
              expiresAt

            listing.resaleOrderId =
              resaleOrder._id

            listing.resaleCommission =
              resaleCommission

            listing.customerServiceFee =
              customerServiceFee

            listing.sellerProceeds =
              estimatedSellerProceeds

            listing.buyerTotal =
              resaleOrder.total

            await listing.save({
              session:
                databaseSession,
            })

            resaleOrderId =
              resaleOrder._id
                .toString()
          },
        )

      if (!resaleOrderId) {
        throw new Error(
          "resale_order_not_created",
        )
      }

      return jsonResponse(
        {
          success: true,

          data: {
            resaleOrderId,

            reservationId,

            expiresAt:
              expiresAt
                .toISOString(),

            duplicate: false,
          },
        },
        201,
      )
    } catch (error) {
      const code =
        error instanceof Error
          ? error.message
          : "resale_reservation_failed"

      if (
        code ===
        "resale_listing_not_found"
      ) {
        return jsonResponse(
          {
            success: false,
            error: code,
          },
          404,
        )
      }

      if (
        [
          "seller_cannot_buy_own_listing",
          "resale_listing_unavailable",
          "event_not_resellable",
          "resale_price_too_low",
        ].includes(
          code,
        )
      ) {
        return jsonResponse(
          {
            success: false,
            error: code,
          },
          409,
        )
      }

      console.error(
        "Mobile resale reservation failed:",
        error,
      )

      return jsonResponse(
        {
          success: false,
          error:
            "resale_reservation_failed",
        },
        500,
      )
    } finally {
      await databaseSession
        .endSession()
    }
  } catch (error) {
    console.error(
      "Mobile resale reservation preparation failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "resale_reservation_failed",
      },
      500,
    )
  }
}