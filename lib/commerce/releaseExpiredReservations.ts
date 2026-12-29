// lib/commerce/releaseExpiredReservations.ts

import mongoose from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import InventoryReservation from "@/models/InventoryReservation"
import Order from "@/models/Order"
import { releaseTockCredit } from "@/lib/pricing/tockCreditSpending"
import TicketTier from "@/models/TicketTier"

export async function releaseExpiredReservations(
  limit = 100,
) {
  await dbConnect()

  let released = 0

  for (
    let index = 0;
    index < limit;
    index += 1
  ) {
    const expiredReservation =
      await InventoryReservation.findOne({
        status: "active",

        expiresAt: {
          $lte: new Date(),
        },
      })
        .select("_id")
        .lean()

    if (!expiredReservation) {
      break
    }

    const databaseSession =
      await mongoose.startSession()

    try {
      await databaseSession.withTransaction(
        async () => {
          const reservation =
            await InventoryReservation.findOneAndUpdate(
              {
                _id:
                  expiredReservation._id,

                status: "active",

                expiresAt: {
                  $lte:
                    new Date(),
                },
              },

              {
                $set: {
                  status:
                    "expired",

                  releasedAt:
                    new Date(),
                },
              },

              {
                new: true,
                session:
                  databaseSession,
              },
            )

          if (!reservation) {
            return
          }

          const tierUpdate =
            await TicketTier.updateOne(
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

                  version: 1,
                },
              },

              {
                session:
                  databaseSession,
              },
            )

          if (
            tierUpdate.modifiedCount !==
            1
          ) {
            throw new Error(
              "Expired reservation inventory could not be released.",
            )
          }

          if (
            reservation.orderId
          ) {
            await Order.updateOne(
              {
                _id:
                  reservation.orderId,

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
                },
              },

              {
                session:
                  databaseSession,
              },
            )

            // TockCredit held for this checkout is free to spend again
            // (only if the order really did run out, not if it was paid).
            const orderAfter =
              await Order.findById(
                reservation.orderId,
              )
                .select("status")
                .session(
                  databaseSession,
                )
                .lean()

            if (orderAfter?.status === "expired") {
              await releaseTockCredit(
                reservation.orderId,
                databaseSession,
              )
            }
          }

          released += 1
        },
      )
    } finally {
      await databaseSession.endSession()
    }
  }

  return {
    released,
  }
}