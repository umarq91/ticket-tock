import mongoose, {
  Types,
} from "mongoose"

import {
  NextResponse,
} from "next/server"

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

import {
  stopResalePriceDrop,
} from "@/lib/pricing/resalePriceDrops"
import ResaleListing from "@/models/ResaleListing"
import Ticket from "@/models/Ticket"

interface RouteProps {
  params: Promise<{
    listingId: string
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

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function DELETE(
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

  try {
    await dbConnect()

    const databaseSession =
      await mongoose
        .startSession()

    try {
      let cancelled =
        false

      await databaseSession
        .withTransaction(
          async () => {
            const listing =
              await ResaleListing
                .findOne({
                  _id:
                    new Types.ObjectId(
                      listingId,
                    ),

                  sellerId:
                    new Types.ObjectId(
                      mobileUser.id,
                    ),
                })
                .session(
                  databaseSession,
                )

            if (!listing) {
              throw new Error(
                "resale_listing_not_found",
              )
            }

            if (
              listing.status ===
              "cancelled"
            ) {
              cancelled =
                true

              return
            }

            if (
              listing.status !==
              "active"
            ) {
              throw new Error(
                "resale_listing_not_cancellable",
              )
            }

            const ticket =
              await Ticket
                .findOneAndUpdate(
                  {
                    _id:
                      listing.ticketId,

                    customerId:
                      listing.sellerId,

                    status:
                      "listed_for_resale",
                  },

                  {
                    $set: {
                      status:
                        "active",
                    },
                  },

                  {
                    new: true,

                    session:
                      databaseSession,
                  },
                )

            if (!ticket) {
              throw new Error(
                "resale_ticket_conflict",
              )
            }

            listing.status =
              "cancelled"

            listing.cancelledAt =
              new Date()

            listing.reservationId =
              null

            listing.reservedBy =
              null

            listing.reservationExpiresAt =
              null

            listing.resaleOrderId =
              null

            await listing.save({
              session:
                databaseSession,
            })

            cancelled =
              true
          },
        )

      return jsonResponse({
        success: true,

        data: {
          listingId,

          status:
            cancelled
              ? "cancelled"
              : "active",
        },
      })
    } catch (error) {
      const code =
        error instanceof Error
          ? error.message
          : "resale_listing_cancellation_failed"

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
        code ===
          "resale_listing_not_cancellable" ||
        code ===
          "resale_ticket_conflict"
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
        "Mobile resale listing cancellation failed:",
        error,
      )

      return jsonResponse(
        {
          success: false,
          error:
            "resale_listing_cancellation_failed",
        },
        500,
      )
    } finally {
      await databaseSession
        .endSession()
    }
  } catch (error) {
    console.error(
      "Mobile resale cancellation preparation failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "resale_listing_cancellation_failed",
      },
      500,
    )
  }
}
// PATCH { pricingStrategy: "fixed_price" }: the seller stops the price
// drops. The listing keeps the price it has reached.
export async function PATCH(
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

  const body =
    await request
      .json()
      .catch(() => null)

  if (
    body?.pricingStrategy !==
    "fixed_price"
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "validation_failed",
      },
      422,
    )
  }

  const {
    listingId,
  } = await params

  const stopped =
    await stopResalePriceDrop({
      kind: "tickettock",
      listingId,
      sellerId:
        mobileUser.id,
    })

  if (!stopped) {
    return jsonResponse(
      {
        success: false,
        error:
          "resale_listing_not_found",
      },
      404,
    )
  }

  return jsonResponse({
    success: true,
    data: {
      pricingStrategy:
        "fixed_price",
    },
  })
}
