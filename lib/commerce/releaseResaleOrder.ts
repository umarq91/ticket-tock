import mongoose, {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"

import ResaleListing from "@/models/ResaleListing"
import ResaleOrder from "@/models/ResaleOrder"

interface ReleaseResaleOrderParams {
  resaleOrderId: string

  status:
    | "expired"
    | "payment_failed"
    | "cancelled"
}

export async function releaseResaleOrder({
  resaleOrderId,
  status,
}: ReleaseResaleOrderParams) {
  if (
    !Types.ObjectId.isValid(
      resaleOrderId,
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
          await ResaleOrder.findById(
            resaleOrderId,
          ).session(
            databaseSession,
          )

        if (
          !order ||
          order.status ===
            "paid"
        ) {
          return
        }

        order.status =
          status

        order.cancelledAt =
          new Date()

        await order.save({
          session:
            databaseSession,
        })

        await ResaleListing.updateOne(
          {
            _id:
              order.listingId,

            resaleOrderId:
              order._id,

            status:
              "reserved",
          },

          {
            $set: {
              status:
                "active",

              reservationId:
                null,

              reservedBy:
                null,

              reservationExpiresAt:
                null,

              resaleOrderId:
                null,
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