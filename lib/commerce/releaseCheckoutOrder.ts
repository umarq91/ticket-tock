// lib/commerce/releaseCheckoutOrder.ts

import mongoose, {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import InventoryReservation from "@/models/InventoryReservation"
import Order from "@/models/Order"
import Payment from "@/models/Payment"
import { releaseTockCredit } from "@/lib/pricing/tockCreditSpending"
import TicketTier from "@/models/TicketTier"

export async function releaseCheckoutOrder(
  orderId: string,
) {
  if (
    !Types.ObjectId.isValid(
      orderId,
    )
  ) {
    return
  }

  await dbConnect()

  const databaseSession =
    await mongoose.startSession()

  try {
    await databaseSession.withTransaction(
      async () => {
        const order =
          await Order.findById(
            orderId,
          ).session(
            databaseSession,
          )

        if (
          !order ||
          ![
            "pending",
            "checkout_created",
          ].includes(order.status)
        ) {
          return
        }

        const reservations =
          await InventoryReservation.find({
            orderId:
              order._id,

            status: "active",
          }).session(
            databaseSession,
          )

        for (
          const reservation of
          reservations
        ) {
          const updatedTier =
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
            updatedTier.modifiedCount !==
            1
          ) {
            throw new Error(
              "Reserved inventory could not be released.",
            )
          }

          reservation.status =
            "expired"

          reservation.releasedAt =
            new Date()

          await reservation.save({
            session:
              databaseSession,
          })
        }

        order.status =
          "expired"

        await order.save({
          session:
            databaseSession,
        })

        // TockCredit held for this checkout is free to spend again.
        await releaseTockCredit(
          order._id,
          databaseSession,
        )

        await Payment.updateOne(
          {
            orderId:
              order._id,

            status: {
              $in: [
                "pending",
                "processing",
              ],
            },
          },

          {
            $set: {
              status:
                "cancelled",
            },
          },

          {
            session:
              databaseSession,
          },
        )
      },
    )
  } finally {
    await databaseSession.endSession()
  }
}