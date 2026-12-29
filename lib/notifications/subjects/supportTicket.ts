// lib/notifications/subjects/supportTicket.ts
//
// Pure: who should know what about a support ticket. Internal notes are never
// mentioned to the customer: only the last public reply from staff counts.
// Tested in scripts/test-notifications.mjs.
import type { DesiredNotification } from "@/lib/notifications/plan"

type Id = { toString(): string }

export interface SupportTicketFacts {
  _id: Id
  ticketNumber: string
  subject: string
  status: string
  createdById: Id
  assignedToId?: Id | null
  createdAt: Date
  resolvedAt?: Date | null
  closedAt?: Date | null
}

export function supportTicketNotifications(
  ticket: SupportTicketFacts,
  // The last messages everyone can see.
  last: { customerAt: Date | null, staffAt: Date | null },
): DesiredNotification[] {
  const href = `/support/${ticket._id.toString()}`
  const customer = ticket.createdById.toString()
  const params = { number: ticket.ticketNumber, subject: ticket.subject }
  const list: DesiredNotification[] = []

  // Waiting for an answer from us, until someone replies or closes it.
  if (ticket.status === "open" || ticket.status === "waiting_on_support") {
    list.push({
      to: ticket.assignedToId?.toString() ?? "staff",
      name: "staff:reply", type: "staffTicketWaiting", href,
      at: last.customerAt ?? ticket.createdAt, action: true, params,
    })
  }

  if (last.staffAt) {
    list.push({ to: customer, name: "customer:reply", type: "supportReplied", href, at: last.staffAt, params })
  }

  if (ticket.status === "resolved" || ticket.status === "closed") {
    // One notice: closing a ticket that was already resolved is not news.
    list.push({
      to: customer, name: "customer:done", type: "supportResolved", href,
      at: ticket.resolvedAt ?? ticket.closedAt ?? null, params,
    })
  }

  return list
}
