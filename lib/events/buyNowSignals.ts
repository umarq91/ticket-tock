// lib/events/buyNowSignals.ts
//
// What the event page shows to make buying now the smart move, per ticket
// type: how many drops are left before the floor, and how many tickets sold
// since the last drop. Sales counts are only shown when the promoter shows
// ticket counts (Cantina item 5).

import type { Types } from "mongoose"

import { projectRemainingDrops } from "@/lib/pricing/priceDropGuaranteeRules"
import Ticket from "@/models/Ticket"
import type {
  PriceDropTrigger,
  PriceDropType,
} from "@/types/price-drop"

export interface BuyNowSchedule {
  ticketTierId: Types.ObjectId
  trigger?: PriceDropTrigger | null
  dropType: PriceDropType
  dropValue: number
  intervalMinutes?: number | null
  endAt: Date
  startAt?: Date | null
  nextDropAt?: Date | null
  lastDropAt?: Date | null
  maximumDrops?: number | null
  totalDropsApplied?: number | null
}

export interface BuyNowTier {
  _id: Types.ObjectId
  currentPrice: number
  minimumPrice: number
}

export const BUY_NOW_SCHEDULE_FIELDS =
  "ticketTierId trigger dropType dropValue intervalMinutes endAt startAt nextDropAt lastDropAt maximumDrops totalDropsApplied"

export async function getBuyNowSignals({
  tiers,
  schedules,
  showCounts,
}: {
  tiers: BuyNowTier[]
  schedules: BuyNowSchedule[]
  showCounts: boolean
}) {
  const scheduleByTier =
    new Map(
      schedules.map((schedule) => [
        schedule.ticketTierId.toString(),
        schedule,
      ]),
    )

  const signals =
    new Map<
      string,
      {
        dropsLeft: number | null
        // Smallest currency unit: where the price ends after the drops left.
        lowestPrice: number | null
        soldSinceLastDrop: number | null
      }
    >()

  await Promise.all(
    tiers.map(async (tier) => {
      const key = tier._id.toString()
      const schedule = scheduleByTier.get(key)

      if (!schedule) {
        signals.set(key, {
          dropsLeft: null,
          lowestPrice: null,
          soldSinceLastDrop: null,
        })

        return
      }

      const {
        dropsLeft,
        lowestPrice,
      } =
        projectRemainingDrops({
          currentPrice: tier.currentPrice,
          minimumPrice: tier.minimumPrice,
          dropType: schedule.dropType,
          dropValue: schedule.dropValue,
          trigger: schedule.trigger ?? "time",
          nextDropAt: schedule.nextDropAt ?? null,
          intervalMinutes: schedule.intervalMinutes ?? null,
          endAt: schedule.endAt,
          maximumDrops: schedule.maximumDrops ?? null,
          totalDropsApplied: schedule.totalDropsApplied ?? 0,
        })

      const since =
        schedule.lastDropAt ??
        schedule.startAt ??
        null

      const soldSinceLastDrop =
        showCounts && since
          ? await Ticket.countDocuments({
            ticketTierId: tier._id,
            resaleGeneration: 0,
            previousTicketId: null,
            issuedAt: { $gte: since },
            status: {
              $nin: [
                "refunded",
                "cancelled",
                "refund_pending",
              ],
            },
          })
          : null

      signals.set(key, {
        dropsLeft,
        lowestPrice,
        soldSinceLastDrop,
      })
    }),
  )

  return signals
}
