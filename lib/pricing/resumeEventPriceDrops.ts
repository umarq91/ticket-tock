import PriceDropSchedule from "@/models/PriceDropSchedule"

// Rising stages pauses an event's price drops (applyDuePriceDrops skips it).
// When the promoter switches back to price drops, overdue drops would all
// fire at once; move them to now so only one drop happens, then the normal
// interval continues.
export async function resumeEventPriceDrops(
  eventId: string,
) {
  const now =
    new Date()

  await PriceDropSchedule.updateMany(
    {
      eventId,
      status: "active",
      nextDropAt: {
        $lt: now,
      },
    },
    {
      $set: {
        nextDropAt: now,
      },
    },
  )
}
