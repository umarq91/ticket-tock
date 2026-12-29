// lib/events/ticketStages.ts
//
// Rising stages (Event.ticketStages): an event's ticket types are stages
// that open one after another, in the order the promoter added them. A stage
// is open only when every earlier stage is sold out (or its sales ended).
// The promoter can still change any stage's price or quantity at any time.
// With ticketStages off, every ticket type is on sale at once (TicketTock's
// usual price drops apply per ticket type).

export interface StageTier {
  _id: { toString(): string }
  status: string
  totalQuantity: number
  soldQuantity: number
  reservedQuantity: number
  salesEndAt?: Date | null
  createdAt?: Date | null
  currentPrice: number
  name?: string
}

export function tierRemaining(
  tier: StageTier,
) {
  return Math.max(
    0,
    tier.totalQuantity -
      tier.soldQuantity -
      tier.reservedQuantity,
  )
}

// Still selling: active, tickets left, sales not ended.
function stillSelling(
  tier: StageTier,
  now: Date,
) {
  return (
    tier.status === "active" &&
    tierRemaining(tier) > 0 &&
    !(tier.salesEndAt && tier.salesEndAt <= now)
  )
}

export function sortStages<T extends StageTier>(
  tiers: T[],
) {
  return [...tiers].sort(
    (a, b) =>
      (a.createdAt?.getTime() ?? 0) -
      (b.createdAt?.getTime() ?? 0),
  )
}

export interface StageState {
  // Not open yet: an earlier stage is still selling.
  locked: boolean
  // 1-based position in the stage order.
  stageNumber: number
  // For the stage on sale now: what comes next.
  next: {
    tierId: string
    name: string | null
    price: number
  } | null
}

// Stage state per tier id. With stages off, nothing is locked.
export function getStageStates(
  tiers: StageTier[],
  ticketStages: boolean,
  now = new Date(),
) {
  const states =
    new Map<string, StageState>()

  const ordered =
    sortStages(tiers)

  let openFound = false

  ordered.forEach((tier, index) => {
    const selling =
      stillSelling(tier, now)

    const locked =
      ticketStages && openFound

    let next: StageState["next"] = null

    if (
      ticketStages &&
      selling &&
      !openFound
    ) {
      const following =
        ordered
          .slice(index + 1)
          .find(candidate =>
            stillSelling(candidate, now),
          )

      if (following) {
        next = {
          tierId:
            following._id.toString(),
          name:
            following.name ?? null,
          price:
            following.currentPrice,
        }
      }
    }

    if (selling) {
      openFound = true
    }

    states.set(
      tier._id.toString(),
      {
        locked,
        stageNumber: index + 1,
        next,
      },
    )
  })

  return states
}
