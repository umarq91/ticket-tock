import "server-only"

import { listingTimeZone } from "@/lib/commerce/resaleMarkets"
import type { Subject } from "@/lib/notifications/subjects"
import { resaleListingNotifications } from "@/lib/notifications/subjects/resaleListing"
import { resaleOrderNotifications } from "@/lib/notifications/subjects/resaleOrder"
import { supportTicketNotifications } from "@/lib/notifications/subjects/supportTicket"
import ExternalResaleListing from "@/models/ExternalResaleListing"
import ExternalResaleOrder from "@/models/ExternalResaleOrder"
import SupportMessage from "@/models/SupportMessage"
import SupportTicket from "@/models/SupportTicket"

const ids = (rows: { _id: { toString(): string } }[]) => rows.map(row => row._id.toString())

export const resaleSubjects = {
  resale_order: {
    async describe(id, now) {
      const order = await ExternalResaleOrder.findById(id).lean()
      if (!order) return []
      const listing = await ExternalResaleListing.findById(order.listingId)
        .select("event.name event.timeZone").lean()
      return resaleOrderNotifications(
        order,
        { eventName: listing?.event?.name ?? "", timeZone: listingTimeZone(listing?.event) },
        now,
      )
    },
    async active(_now, limit) {
      return ids(await ExternalResaleOrder.find({
        status: { $in: ["awaiting_transfer", "transfer_sent", "delivered", "claim_open", "payout_due", "payout_processing"] },
      }).select("_id").sort({ updatedAt: -1 }).limit(limit).lean())
    },
  },

  resale_listing: {
    async describe(id, now) {
      const listing = await ExternalResaleListing.findById(id)
        .select("status event createdAt sellerId verification removal").lean()
      return listing ? resaleListingNotifications(listing, listingTimeZone(listing.event), now) : []
    },
    async active(_now, limit) {
      return ids(await ExternalResaleListing.find({ status: "pending_review" })
        .select("_id").sort({ createdAt: -1 }).limit(limit).lean())
    },
  },

  support_ticket: {
    async describe(id) {
      const ticket = await SupportTicket.findById(id)
        .select("ticketNumber subject status createdById assignedToId createdAt resolvedAt closedAt").lean()
      if (!ticket) return []
      const lastFrom = (staff: boolean) => SupportMessage.findOne({
        ticketId: ticket._id,
        internalNote: false,
        authorId: staff ? { $ne: ticket.createdById } : ticket.createdById,
      }).sort({ createdAt: -1 }).select("createdAt").lean()
      const [customer, staff] = await Promise.all([lastFrom(false), lastFrom(true)])
      return supportTicketNotifications(
        ticket as typeof ticket & { createdAt: Date },
        { customerAt: customer?.createdAt ?? null, staffAt: staff?.createdAt ?? null },
      )
    },
    async active(_now, limit) {
      return ids(await SupportTicket.find({ status: { $in: ["open", "waiting_on_support"] } })
        .select("_id").sort({ lastMessageAt: -1 }).limit(limit).lean())
    },
  },
} satisfies Record<string, Subject>
