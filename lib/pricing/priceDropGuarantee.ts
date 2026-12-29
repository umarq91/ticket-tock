// lib/pricing/priceDropGuarantee.ts
//
// The price-drop guarantee. When the price of a ticket type drops (on its
// schedule, or because the promoter edited it lower), everyone who bought
// that ticket type on TicketTock at a higher price gets the difference as
// TockCredit (models/TockCredit.ts), up to the service fee they paid for that
// ticket, and a push notification. Only first-hand tickets count (not
// TockTrade resales), only while the buyer still holds them, and never for
// the promoter or their team. Credit can be spent once the event has taken
// place. Switched by PRICE_DROP_GUARANTEE_ENABLED.

import { Types } from "mongoose"

import { dbConnect } from "@/lib/dbConnect"
import { PRICE_DROP_GUARANTEE_ENABLED } from "@/lib/features"
import { sendNativePushNotification } from "@/lib/notifications/sendNativePushNotification"
import { syncNotifications } from "@/lib/notifications/sync"
import {
  GUARANTEE_TICKET_STATUSES,
  creditToAdd,
  serviceFeePerTicket,
} from "@/lib/pricing/priceDropGuaranteeRules"
import { toMajorUnits } from "@/lib/pricing/currencyUnits"
import { getCreditEntries } from "@/lib/pricing/tockCreditSpending"
import Event from "@/models/Event"
import Order from "@/models/Order"
import PromoterTeamMember from "@/models/PromoterTeamMember"
import Ticket from "@/models/Ticket"
import TicketTier from "@/models/TicketTier"
import TockCredit from "@/models/TockCredit"
import type { CommerceCurrency } from "@/types/commerce"

function guaranteeStartsAt() {
  const value =
    process.env.PRICE_DROP_GUARANTEE_STARTS_AT

  if (!value) {
    return null
  }

  const date = new Date(value)

  return Number.isNaN(date.getTime())
    ? null
    : date
}

function isDuplicateKeyError(error: unknown) {
  if (
    typeof error !== "object" ||
    error === null
  ) {
    return false
  }

  const { code, writeErrors } =
    error as {
      code?: number
      writeErrors?: { code?: number }[]
    }

  return (
    code === 11000 ||
    (Array.isArray(writeErrors) &&
      writeErrors.length > 0 &&
      writeErrors.every(
        (writeError) =>
          writeError.code === 11000,
      ))
  )
}

// The promoter and everyone ever on their team: they can't earn credit on
// their own events (buying early with friends, then dropping the price).
async function promoterSideUserIds(
  promoterId: Types.ObjectId,
) {
  const members =
    await PromoterTeamMember.find({
      ownerId: promoterId,
      userId: { $ne: null },
    })
      .select("userId")
      .lean()

  return new Set([
    promoterId.toString(),
    ...members.map((member) =>
      String(member.userId),
    ),
  ])
}

// The service fee paid for each ticket, from its order line: the most
// credit that ticket can earn.
async function serviceFeeCaps(
  tickets: {
    _id: Types.ObjectId
    orderId: Types.ObjectId
    acquisitionPrice: number
  }[],
  ticketTierId: Types.ObjectId,
) {
  const orders =
    await Order.find({
      _id: {
        $in: [
          ...new Set(
            tickets.map((ticket) =>
              ticket.orderId.toString(),
            ),
          ),
        ].map((id) => new Types.ObjectId(id)),
      },
    })
      .select("items customerServiceFeeRateBps")
      .lean()

  const byOrder =
    new Map(
      orders.map((order) => [
        order._id.toString(),
        order,
      ]),
    )

  return new Map(
    tickets.map((ticket) => {
      const order =
        byOrder.get(ticket.orderId.toString())

      const line =
        order?.items.find(
          (item) =>
            item.ticketTierId.toString() ===
            ticketTierId.toString(),
        )

      return [
        ticket._id.toString(),
        order
          ? serviceFeePerTicket({
            lineServiceFee:
              line?.customerServiceFee,
            quantity: line?.quantity,
            unitPrice:
              line?.unitPrice ??
              ticket.acquisitionPrice,
            feeRateBps:
              line?.customerServiceFeeRateBps ??
              order.customerServiceFeeRateBps,
          })
          : 0,
      ]
    }),
  )
}

// Called after a ticket type's price drops. Safe to run again for the same
// drop: each ticket's credit is capped at what it paid minus the new price,
// and the database refuses a second entry for the same ticket and price.
export async function grantPriceDropCredits({
  ticketTierId,
  newPrice,
}: {
  ticketTierId: string
  newPrice: number
}) {
  if (!PRICE_DROP_GUARANTEE_ENABLED) {
    return { tickets: 0, credited: 0 }
  }

  await dbConnect()

  const tier =
    await TicketTier.findById(ticketTierId)
      .select("eventId currency")
      .lean()

  if (!tier) {
    return { tickets: 0, credited: 0 }
  }

  const event =
    await Event.findById(tier.eventId)
      .select("promoterId")
      .lean()

  if (!event) {
    return { tickets: 0, credited: 0 }
  }

  const excludedUserIds =
    await promoterSideUserIds(
      event.promoterId,
    )

  const startsAt = guaranteeStartsAt()

  const candidates =
    await Ticket.find({
      ticketTierId: tier._id,
      resaleGeneration: 0,
      previousTicketId: null,
      status: {
        $in: [...GUARANTEE_TICKET_STATUSES],
      },
      acquisitionPrice: {
        $gt: newPrice,
      },
      ...(startsAt
        ? { issuedAt: { $gte: startsAt } }
        : {}),
    })
      .select("_id orderId customerId eventId acquisitionPrice")
      .lean()

  const tickets =
    candidates.filter(
      (ticket) =>
        !excludedUserIds.has(
          ticket.customerId.toString(),
        ),
    )

  if (tickets.length === 0) {
    return { tickets: 0, credited: 0 }
  }

  const existing =
    await TockCredit.aggregate<{
      _id: Types.ObjectId
      total: number
    }>([
      {
        $match: {
          ticketId: {
            $in: tickets.map(
              (ticket) => ticket._id,
            ),
          },
        },
      },
      {
        $group: {
          _id: "$ticketId",
          total: { $sum: "$amount" },
        },
      },
    ])

  const creditedByTicket =
    new Map(
      existing.map((entry) => [
        entry._id.toString(),
        entry.total,
      ]),
    )

  const currency =
    tier.currency as CommerceCurrency

  const caps =
    await serviceFeeCaps(
      tickets,
      tier._id,
    )

  const entries =
    tickets
      .map((ticket) => ({
        ticket,
        amount:
          creditToAdd({
            paidPrice:
              ticket.acquisitionPrice,
            newPrice,
            alreadyCredited:
              creditedByTicket.get(
                ticket._id.toString(),
              ) ?? 0,
            cap:
              caps.get(
                ticket._id.toString(),
              ) ?? 0,
          }),
      }))
      .filter((entry) => entry.amount > 0)
      .map(({ ticket, amount }) => ({
        userId: ticket.customerId,
        ticketId: ticket._id,
        orderId: ticket.orderId,
        eventId: ticket.eventId,
        ticketTierId: tier._id,
        currency,
        amount,
        reason: "price_drop" as const,
        coveredDownTo: newPrice,
      }))

  if (entries.length === 0) {
    return { tickets: 0, credited: 0 }
  }

  let inserted = entries

  try {
    await TockCredit.insertMany(entries, {
      ordered: false,
    })
  } catch (error) {
    if (!isDuplicateKeyError(error)) {
      const partial =
        error as {
          insertedDocs?: unknown[]
        }

      if (
        !Array.isArray(partial.insertedDocs)
      ) {
        throw error
      }
    }

    // Another run got there first for some tickets: only notify for the
    // entries that are ours.
    const saved =
      await TockCredit.find({
        ticketId: {
          $in: entries.map(
            (entry) => entry.ticketId,
          ),
        },
        coveredDownTo: newPrice,
        createdAt: {
          $gte: new Date(Date.now() - 60_000),
        },
      })
        .select("ticketId")
        .lean()

    const savedIds =
      new Set(
        saved.map((entry) =>
          entry.ticketId.toString(),
        ),
      )

    inserted =
      entries.filter((entry) =>
        savedIds.has(
          entry.ticketId.toString(),
        ),
      )
  }

  for (const userId of new Set(inserted.map((entry) => entry.userId.toString()))) {
    await syncNotifications("tock_credit", userId)
  }

  await notifyCreditEarned({
    entries: inserted,
    currency,
    eventId: tier.eventId.toString(),
  })

  return {
    tickets: inserted.length,
    credited: inserted.reduce(
      (sum, entry) => sum + entry.amount,
      0,
    ),
  }
}

async function notifyCreditEarned({
  entries,
  currency,
  eventId,
}: {
  entries: {
    userId: Types.ObjectId
    amount: number
  }[]
  currency: CommerceCurrency
  eventId: string
}) {
  if (entries.length === 0) {
    return
  }

  const event =
    await Event.findById(eventId)
      .select("slug content")
      .lean()
      .catch(() => null)

  const totals = new Map<string, number>()

  for (const entry of entries) {
    const key = entry.userId.toString()

    totals.set(
      key,
      (totals.get(key) ?? 0) + entry.amount,
    )
  }

  const title =
    (event?.content as { es?: { title?: string } } | undefined)
      ?.es?.title ?? "Ticket-Tock"

  await Promise.allSettled(
    [...totals].map(([userId, total]) => {
      const amount =
        new Intl.NumberFormat("es-MX", {
          maximumFractionDigits:
            currency === "CLP" ? 0 : 2,
        }).format(
          toMajorUnits(total, currency),
        )

      // Spanish, like our other customer pushes: most buyers are in Mexico.
      return sendNativePushNotification({
        userId,
        title: "TockCredit",
        body: `Bajó el precio de ${title}: sumamos ${currency} ${amount} a tu TockCredit. Podrás usarlo después del evento.`,
        url: "/account",
        tag: `tock-credit-${eventId}`,
      })
    }),
  )
}

export interface TockCreditBalance {
  currency: CommerceCurrency
  // Smallest currency unit. Ready to spend: its event has taken place, not
  // yet expired, minus what was spent or is held in a checkout.
  amount: number
  // Smallest currency unit. Earned, but its event hasn't taken place yet.
  pending: number
  // ISO date the soonest-expiring ready credit must be used by, if any.
  useBy: string | null
}

// A customer's TockCredit, per currency, split into what can be spent now
// and what unlocks after its event. Credit from a ticket that was refunded,
// cancelled or disputed does not count, nor does expired credit.
export async function getTockCreditBalance(
  userId: string,
  now = new Date(),
): Promise<TockCreditBalance[]> {
  // Credit held by a checkout the customer left is shown as theirs: a new
  // checkout frees it (lib/commerce/releaseOtherCreditCheckouts.ts).
  const entries =
    await getCreditEntries(userId, {
      openCheckoutsCountAsAvailable: true,
    })

  const totals =
    new Map<CommerceCurrency, TockCreditBalance>()

  for (const entry of entries) {
    if (entry.remaining <= 0 || entry.expiresAt <= now) {
      continue
    }

    const total =
      totals.get(entry.currency) ??
      { currency: entry.currency, amount: 0, pending: 0, useBy: null }

    if (entry.unlocksAt && entry.unlocksAt <= now) {
      total.amount += entry.remaining

      const expiresAt =
        entry.expiresAt.toISOString()

      if (!total.useBy || expiresAt < total.useBy) {
        total.useBy = expiresAt
      }
    } else {
      total.pending += entry.remaining
    }

    totals.set(entry.currency, total)
  }

  return [...totals.values()].filter(
    (total) =>
      total.amount > 0 || total.pending > 0,
  )
}
