import mongoose, {
  Types,
} from "mongoose"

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

export async function DELETE(
  _request: Request,
  {
    params,
  }: RouteProps,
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
    listingId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      listingId,
    )
  ) {
    return apiError(
      "invalid_listing_id",
      400,
    )
  }

  await dbConnect()

  const databaseSession =
    await mongoose.startSession()

  try {
    let cancelled =
      false

    await databaseSession.withTransaction(
      async () => {
        const listing =
          await ResaleListing.findOne({
            _id:
              new Types.ObjectId(
                listingId,
              ),

            sellerId:
              new Types.ObjectId(
                session.user.id,
              ),
          }).session(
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
          await Ticket.findOneAndUpdate(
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
              new:
                true,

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

        await listing.save({
          session:
            databaseSession,
        })

        cancelled =
          true
      },
    )

    return apiSuccess({
      listingId,
      status:
        cancelled
          ? "cancelled"
          : "active",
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
      return apiError(
        code,
        404,
      )
    }

    if (
      code ===
        "resale_listing_not_cancellable" ||
      code ===
        "resale_ticket_conflict"
    ) {
      return apiError(
        code,
        409,
      )
    }

    console.error(
      "Resale listing cancellation failed:",
      error,
    )

    return apiError(
      "resale_listing_cancellation_failed",
      500,
    )
  } finally {
    await databaseSession.endSession()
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
  const session =
    await auth()

  if (!session?.user?.id) {
    return apiError(
      "authentication_required",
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
    return apiError(
      "validation_failed",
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
        session.user.id,
    })

  if (!stopped) {
    return apiError(
      "resale_listing_not_found",
      404,
    )
  }

  return apiSuccess({
    pricingStrategy:
      "fixed_price",
  })
}
