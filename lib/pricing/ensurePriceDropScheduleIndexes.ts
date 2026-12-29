// lib/pricing/ensurePriceDropScheduleIndexes.ts
//
// TockTrade listings now use price-drop schedules too, so a schedule no
// longer always has its own ticket type. The old index made ticketTierId
// unique across every schedule, which would refuse the second resale
// schedule. Once per server process, before the first resale schedule is
// written or the pricing worker runs:
// 1. schedules saved before scopes existed are marked "ticket_tier";
// 2. the old plain unique index ticketTierId_1 is swapped for a normal one;
// 3. the partial unique index (one schedule per ticket type) is created.
// Every step is safe to repeat, on the test site and on live.

import {
  dbConnect,
} from "@/lib/dbConnect"
import PriceDropSchedule, {
  TICKET_TIER_SCHEDULE_INDEX_NAME,
} from "@/models/PriceDropSchedule"

const LEGACY_INDEX_NAME =
  "ticketTierId_1"

let ensured:
  | Promise<void>
  | null = null

async function run() {
  await dbConnect()

  const collection =
    PriceDropSchedule.collection

  await collection.updateMany(
    {
      scope: {
        $exists: false,
      },
    },
    {
      $set: {
        scope: "ticket_tier",
      },
    },
  )

  const indexes =
    await collection.indexes()

  const legacy =
    indexes.find(
      (index) =>
        index.name ===
          LEGACY_INDEX_NAME &&
        index.unique === true,
    )

  if (legacy) {
    await collection.dropIndex(
      LEGACY_INDEX_NAME,
    )

    await collection.createIndex(
      {
        ticketTierId: 1,
      },
      {
        name: LEGACY_INDEX_NAME,
      },
    )
  }

  if (
    !indexes.some(
      (index) =>
        index.name ===
        TICKET_TIER_SCHEDULE_INDEX_NAME,
    )
  ) {
    await collection.createIndex(
      {
        ticketTierId: 1,
      },
      {
        name:
          TICKET_TIER_SCHEDULE_INDEX_NAME,
        unique: true,
        partialFilterExpression: {
          scope: "ticket_tier",
        },
      },
    )
  }
}

export function ensurePriceDropScheduleIndexes() {
  ensured ??=
    run().catch((error) => {
      ensured = null
      throw error
    })

  return ensured
}
