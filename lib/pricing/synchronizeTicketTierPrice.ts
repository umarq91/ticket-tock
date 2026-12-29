// lib/pricing/synchronizeTicketTierPrice.ts

import {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  applyScheduledPriceDrop,
} from "@/lib/pricing/applyScheduledPriceDrop"
import PriceDropSchedule from "@/models/PriceDropSchedule"

const MAX_CATCH_UP_DROPS =
  100

export async function synchronizeTicketTierPrice(
  ticketTierId: string,
) {
  if (
    !Types.ObjectId.isValid(
      ticketTierId,
    )
  ) {
    return
  }

  await dbConnect()

  for (
    let index = 0;
    index < MAX_CATCH_UP_DROPS;
    index += 1
  ) {
    const now =
      new Date()

    const schedule =
      await PriceDropSchedule.findOne({
        ticketTierId,
        status: "active",
        nextDropAt: {
          $lte: now,
        },
      })
        .select("_id")
        .lean()

    if (!schedule) {
      return
    }

    try {
      await applyScheduledPriceDrop(
        schedule._id.toString(),
      )
    } catch (error) {
      console.warn(
        "Price synchronization retry:",
        error,
      )
    }
  }

  console.warn(
    `Price catch-up limit reached for tier ${ticketTierId}.`,
  )
}