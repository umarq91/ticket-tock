// lib/notifications/subjects/platformRules.ts
//
// Pure: who should know what about TicketTock's own records (events, ticket
// orders, refunds, producer money, teams, credit, referrals), read only from
// the record as it is now. The records are loaded in ./platform.ts.
// Tested in scripts/test-notifications-platform.mjs.
import type { DesiredNotification } from "@/lib/notifications/plan"

const DAY = 24 * 60 * 60 * 1000

type Id = { toString(): string }
type When = Date | null | undefined

export interface EventLabel {
  name: string
  timeZone: string
}

const iso = (date: When) => date?.toISOString() ?? null
const future = (date: When, now: Date) => date && date > now ? date : null
const same = (a: Id | null | undefined, b: Id) => a?.toString() === b.toString()

// Notes written by staff can be long; the page has the whole text.
function short(note: string | null | undefined) {
  const text = note?.trim() ?? ""
  return !text ? null : text.length > 280 ? `${text.slice(0, 279)}…` : text
}

const label = (event: EventLabel) => ({ event: event.name, timeZone: event.timeZone })

// ---- Events ----

export interface EventFacts {
  _id: Id
  promoterId: Id
  status: string
  startsAt: Date
  submittedAt?: When
  publishedAt?: When
  reviewedAt?: When
  reviewedBy?: Id | null
  rejectionReason?: string | null
  cancelledAt?: When
  cancelledBy?: Id | null
  cancellationReason?: string | null
  cancellationRequestedAt?: When
  cancellationRequestReason?: string | null
}

export function eventNotifications(
  event: EventFacts,
  eventLabel: EventLabel,
  // Only looked up for a cancelled event.
  ticketHolderIds: string[],
  features: { primary: boolean },
  now: Date,
): DesiredNotification[] {
  const id = event._id.toString()
  const promoter = event.promoterId.toString()
  const adminHref = `/dashboard/admin/events/${id}`
  const params = { ...label(eventLabel), startsAt: iso(event.startsAt) }
  const list: DesiredNotification[] = []

  if (event.status === "cancelled") {
    for (const holder of ticketHolderIds) {
      list.push({
        to: holder, name: "holder:cancelled", type: "eventCancelled", href: "/tickets",
        at: event.cancelledAt, params: { ...params, note: short(event.cancellationReason) },
      })
    }
    // Whoever cancelled it already knows.
    if (event.cancelledAt && !same(event.cancelledBy, event.promoterId)) {
      list.push({
        to: promoter, name: "promoter:cancelled", type: "eventCancelledPromoter", href: "/dashboard/finance",
        at: event.cancelledAt, params: { ...params, note: short(event.cancellationReason) },
      })
    }
    return list
  }

  if (event.cancellationRequestedAt) {
    list.push({
      to: "admins", name: "admin:cancellation", type: "adminEventCancellation", href: adminHref,
      at: event.cancellationRequestedAt, action: true, dueAt: future(event.startsAt, now),
      params: { ...params, note: short(event.cancellationRequestReason) },
    })
  }

  // An event that has already started can't be published any more.
  const upcoming = event.startsAt > now
  if (event.status === "pending_review" && upcoming) {
    list.push({
      to: "admins", name: "admin:review", type: "adminEventReview", href: adminHref,
      at: event.submittedAt, action: true, dueAt: event.startsAt, params,
    })
  }

  // The promoter's own event pages are closed while only resale is open.
  if (features.primary) {
    const editHref = `/dashboard/events/${id}/edit`
    if (event.status === "rejected" && upcoming) {
      list.push({
        to: promoter, name: "promoter:review", type: "eventRejected", href: editHref,
        at: event.reviewedAt, action: true, params: { ...params, note: short(event.rejectionReason) },
      })
    } else if (["published", "paused", "completed"].includes(event.status) && event.publishedAt &&
      // Published by the promoter's own click: nothing to announce.
      event.reviewedBy && !same(event.reviewedBy, event.promoterId)) {
      list.push({
        to: promoter, name: "promoter:review", type: "eventPublished", href: editHref,
        at: event.publishedAt, params,
      })
    }
  }

  return list
}

// A new date has no record of its own, so the date is part of the id
// ("<event id>:<new start>"), and it only counts while it is still the date.
export function rescheduleSubjectId(eventId: Id, startsAt: Date) {
  return `${eventId.toString()}:${startsAt.getTime()}`
}

export function parseRescheduleSubjectId(id: string) {
  const match = /^([0-9a-f]{24}):(\d{1,16})$/.exec(id)
  return match ? { eventId: match[1], startsAt: Number(match[2]) } : null
}

export function rescheduleNotifications(
  event: { _id: Id, promoterId: Id, status: string, startsAt: Date },
  newStart: number,
  eventLabel: EventLabel,
  ticketHolderIds: string[],
  features: { primary: boolean },
): DesiredNotification[] {
  if (event.startsAt.getTime() !== newStart || !["published", "paused"].includes(event.status)) return []
  const params = { ...label(eventLabel), startsAt: iso(event.startsAt) }
  return [
    ...ticketHolderIds.map((to): DesiredNotification => ({
      to, name: "holder:rescheduled", type: "eventRescheduled", href: "/tickets", params,
    })),
    {
      to: event.promoterId.toString(), name: "promoter:rescheduled", type: "eventRescheduledPromoter",
      href: features.primary ? `/dashboard/events/${event._id.toString()}/edit` : "/dashboard/finance",
      params,
    },
  ]
}

// ---- Ticket orders ----

export interface TicketOrderFacts {
  _id: Id
  customerId: Id
  promoterId: Id
  paidAt?: When
  subtotal: number
  currency: string
  items: { quantity: number }[]
}

export function ticketOrderNotifications(
  order: TicketOrderFacts,
  event: EventLabel & { cancelled: boolean },
): DesiredNotification[] {
  // Paid at the moment the event was cancelled: it is being refunded.
  if (!order.paidAt || event.cancelled) return []
  const params = {
    ...label(event),
    quantity: order.items.reduce((total, item) => total + item.quantity, 0),
  }
  return [
    {
      to: order.customerId.toString(), name: "buyer:paid", type: "orderPaid",
      href: `/orders/${order._id.toString()}`, at: order.paidAt, params,
    },
    {
      to: order.promoterId.toString(), name: "promoter:sale", type: "ticketsSold",
      href: "/dashboard/finance", at: order.paidAt,
      params: { ...params, amount: order.subtotal, currency: order.currency },
    },
  ]
}

// ---- Ticket refunds ----

// How long a refund cancelled at Stripe stays on the admins' list. Nothing
// in the app can finish it, so it can't close by itself.
const CANCELLED_REFUND_OPEN_MS = 30 * DAY

export interface TicketRefundFacts {
  _id: Id
  orderId: Id
  customerId: Id
  promoterId: Id
  currency: string
  amount: number
  ticketSubtotal: number
  taxAmount: number
  serviceFeeAmount: number
  commissionRefund: number
  status: string
  requiresRecovery: boolean
  reviewNote?: string | null
  requestedAt: Date
  rejectedAt?: When
  completedAt?: When
  failedAt?: When
}

export function ticketRefundNotifications(
  refund: TicketRefundFacts,
  event: EventLabel & { startsAt: Date | null },
  // Another refund for the same tickets has taken this one's place.
  replaced: boolean,
  now: Date,
): DesiredNotification[] {
  const params = { ...label(event), amount: refund.amount, currency: refund.currency }
  const list: DesiredNotification[] = []
  // One notice for the customer, which follows the refund.
  const customer = (type: DesiredNotification["type"], at: When, note: string | null = null) => list.push({
    to: refund.customerId.toString(), name: "customer:refund", type,
    href: `/orders/${refund.orderId.toString()}`, at, params: { ...params, note },
  })

  if (refund.status === "requested") {
    list.push({
      to: "admins", name: "admin:review", type: "adminTicketRefundReview", href: "/dashboard/admin/refunds",
      at: refund.requestedAt, action: true, dueAt: future(event.startsAt, now), params,
    })
  }

  if (refund.status === "rejected") customer("refundRejected", refund.rejectedAt, short(refund.reviewNote))

  if (refund.status === "succeeded") {
    customer("refundSucceeded", refund.completedAt)
    // Same sum as recoveryAmount in lib/commerce/reconcileStripeRefund.ts.
    const owed = Math.max(0,
      refund.ticketSubtotal - refund.commissionRefund - refund.taxAmount + refund.serviceFeeAmount)
    if (refund.requiresRecovery && owed > 0) {
      list.push({
        to: refund.promoterId.toString(), name: "promoter:owed", type: "promoterRefundOwed",
        href: "/dashboard/finance", at: refund.completedAt, params: { ...params, amount: owed },
      })
    }
  }

  // A request withdrawn by an event cancellation has no failedAt.
  const stopped = refund.status === "failed" ||
    (["cancelled", "canceled"].includes(refund.status) && Boolean(refund.failedAt))
  if (stopped && !replaced) {
    customer("refundDelayed", refund.failedAt)
    if (refund.status === "failed" || (refund.failedAt && now.getTime() - refund.failedAt.getTime() < CANCELLED_REFUND_OPEN_MS)) {
      list.push({
        to: "admins", name: "admin:failed", type: "adminTicketRefundFailed", href: "/dashboard/admin/refunds",
        at: refund.failedAt, action: true, params,
      })
    }
  }

  return list
}

// ---- Card disputes on ticket sales ----

export interface TicketDisputeFacts {
  eventId: Id
  promoterId: Id
  amount: number
  currency: string
  status: string
  evidenceDueBy?: When
  createdAt: Date
}

export const DISPUTE_NEEDS_ANSWER = ["needs_response", "warning_needs_response"] as const

export function ticketDisputeNotifications(dispute: TicketDisputeFacts, event: EventLabel): DesiredNotification[] {
  const promoter = dispute.promoterId.toString()
  const params = {
    ...label(event), amount: dispute.amount, currency: dispute.currency, deadlineAt: iso(dispute.evidenceDueBy),
  }
  const list: DesiredNotification[] = [{
    to: promoter, name: "promoter:opened", type: "promoterDisputeOpened", href: "/dashboard/finance",
    at: dispute.createdAt, params,
  }]

  if ((DISPUTE_NEEDS_ANSWER as readonly string[]).includes(dispute.status)) {
    list.push({
      to: "admins", name: "admin:answer", type: "adminTicketDispute",
      href: `/dashboard/admin/events/${dispute.eventId.toString()}`,
      at: dispute.createdAt, action: true, dueAt: dispute.evidenceDueBy, params,
    })
  }

  // No time: resolvedAt is written again by every repeated webhook.
  if (["won", "warning_closed", "prevented"].includes(dispute.status)) {
    list.push({ to: promoter, name: "promoter:result", type: "promoterDisputeWon", href: "/dashboard/finance", params })
  } else if (dispute.status === "lost") {
    list.push({ to: promoter, name: "promoter:result", type: "promoterDisputeLost", href: "/dashboard/finance", params })
  }
  return list
}

// ---- Early payouts ----

export interface EarlyPayoutFacts {
  _id: Id
  currency: string
  requestedAmount: number
  status: string
  settlementId?: Id | null
  failureReason?: string | null
  requestedAt: Date
  reviewedAt?: When
  rejectedAt?: When
  completedAt?: When
}

// All of a promoter's recent requests together: a refund or a dispute
// cancels them by promoter, not one by one.
export function earlyPayoutNotifications(
  requests: EarlyPayoutFacts[],
  promoter: { id: string, name: string },
): DesiredNotification[] {
  return requests.flatMap((request): DesiredNotification[] => {
    const id = request._id.toString()
    const params = { promoter: promoter.name, amount: request.requestedAmount, currency: request.currency }
    const admins = { to: "admins", name: `admin:${id}`, href: "/dashboard/admin/early-payouts", action: true, params }
    const result = { to: promoter.id, name: `promoter:${id}`, href: "/dashboard/finance", params }

    if (request.status === "requested") {
      return [{ ...admins, type: "adminEarlyPayoutReview", at: request.requestedAt }]
    }
    // Approved, but no transfer could be prepared. Once there is one, its
    // settlement tells the admins.
    if (request.status === "processing" && request.failureReason && !request.settlementId) {
      return [{ ...admins, name: `admin:stuck:${id}`, type: "adminEarlyPayoutStuck" }]
    }
    if (request.status === "rejected") {
      return [{ ...result, type: "earlyPayoutRejected", at: request.rejectedAt }]
    }
    if (request.status === "cancelled" || (request.status === "failed" && !request.settlementId)) {
      return [{ ...result, type: "earlyPayoutCancelled", at: request.completedAt ?? request.reviewedAt }]
    }
    return []
  })
}

// ---- Settlements (producer payouts) ----

export interface SettlementFacts {
  promoterId: Id
  settlementNumber: string
  currency: string
  transferAmount: number
  status: string
  failureCode?: string | null
  transferredAt?: When
}

export function settlementNotifications(
  settlement: SettlementFacts,
  promoter: { name: string, accountReady: boolean },
): DesiredNotification[] {
  const to = settlement.promoterId.toString()
  const params = {
    promoter: promoter.name, number: settlement.settlementNumber,
    amount: settlement.transferAmount, currency: settlement.currency,
  }
  if (settlement.status === "transferred") {
    return [{
      to, name: "promoter:paid", type: "settlementPaid", href: "/dashboard/finance",
      at: settlement.transferredAt, params,
    }]
  }
  if (settlement.status !== "failed") return []

  const list: DesiredNotification[] = [{
    to: "admins", name: "admin:failed", type: "adminSettlementFailed", href: "/dashboard/admin/promoters",
    action: true, params,
  }]
  // Stripe wants more from the promoter, or their bank sent the money back.
  if (!promoter.accountReady ||
    ["outbound_payment_failed", "outbound_payment_returned"].includes(settlement.failureCode ?? "")) {
    list.push({
      to, name: "promoter:account", type: "settlementAccountProblem", href: "/dashboard/payouts",
      action: true, params,
    })
  }
  return list
}

// ---- Balance changes and repayments ----

export interface AdjustmentFacts {
  promoterId: Id
  type: string
  amount: number
  currency: string
  createdAt: Date
}

// The admin's reason is internal (the finance page doesn't show it either).
export function adjustmentNotifications(entry: AdjustmentFacts): DesiredNotification[] {
  if (entry.type !== "manual_adjustment" || entry.amount === 0) return []
  return [{
    to: entry.promoterId.toString(), name: "promoter:adjustment",
    type: entry.amount > 0 ? "balanceCredited" : "balanceDebited", href: "/dashboard/finance",
    at: entry.createdAt, params: { amount: Math.abs(entry.amount), currency: entry.currency },
  }]
}

export interface RepaymentFacts {
  promoterId: Id
  amount: number
  currency: string
  status: string
  paidAt?: When
}

export function repaymentNotifications(repayment: RepaymentFacts): DesiredNotification[] {
  const paid = repayment.status === "succeeded"
  // An expired checkout was simply left unpaid.
  if (!paid && repayment.status !== "failed") return []
  return [{
    to: repayment.promoterId.toString(), name: "promoter:repayment",
    type: paid ? "repaymentPaid" : "repaymentFailed", href: "/dashboard/finance",
    at: paid ? repayment.paidAt : null, params: { amount: repayment.amount, currency: repayment.currency },
  }]
}

// ---- Promoter accounts ----

export function promoterNotifications(
  user: { _id: Id, name: string, role: string, promoterStatus: string, createdAt: Date, updatedAt: Date },
  features: { primary: boolean },
): DesiredNotification[] {
  // Promoters only sell tickets while primary ticketing is open.
  if (user.role !== "promoter" || !features.primary) return []
  const to = user._id.toString()
  if (user.promoterStatus === "pending") {
    return [{
      to: "admins", name: "admin:review", type: "adminPromoterReview", href: "/dashboard/admin/promoters",
      at: user.createdAt, action: true, params: { promoter: user.name },
    }]
  }
  // The decision has no date of its own; this is only read right after it.
  if (user.promoterStatus === "approved") {
    return [{ to, name: "promoter:review", type: "promoterApproved", href: "/dashboard", at: user.updatedAt }]
  }
  if (user.promoterStatus === "rejected") {
    return [{ to, name: "promoter:review", type: "promoterRejected", href: "/support/new", at: user.updatedAt }]
  }
  return []
}

// ---- Resale of TicketTock tickets ----

export interface ResaleSaleFacts {
  sellerId: Id
  buyerId: Id
  currency: string
  total: number
  sellerProceeds?: number | null
  estimatedSellerProceeds: number
  status: string
  paidAt?: When
  refundedAt?: When
}

export function resaleSaleNotifications(
  order: ResaleSaleFacts,
  event: EventLabel,
  // The seller's payout was stopped before it was sent.
  payoutCancelled: boolean,
): DesiredNotification[] {
  if (!order.paidAt) return []
  const seller = order.sellerId.toString()
  const buyer = order.buyerId.toString()
  const params = { ...label(event), currency: order.currency }
  const list: DesiredNotification[] = [
    { to: buyer, name: "buyer:bought", type: "resaleBought", href: "/tickets", at: order.paidAt, params },
    {
      to: seller, name: "seller:sold", type: "resaleSold", href: "/tickets?view=past", at: order.paidAt,
      params: { ...params, amount: order.sellerProceeds ?? order.estimatedSellerProceeds },
    },
  ]
  if (order.status === "refunded" && order.refundedAt) {
    list.push({
      to: buyer, name: "buyer:refunded", type: "resaleRefunded", href: "/tickets", at: order.refundedAt,
      params: { ...params, amount: order.total },
    })
    if (payoutCancelled) {
      list.push({
        to: seller, name: "seller:cancelled", type: "resaleSaleCancelled", href: "/tickets",
        at: order.refundedAt, params,
      })
    }
  }
  return list
}

export interface ResellerPayoutFacts {
  eventId: Id
  sellerId: Id
  currency: string
  amount: number
  status: string
  stripeRefundId?: string | null
  failureCount?: number | null
}

export function resellerPayoutNotifications(
  payout: ResellerPayoutFacts,
  event: EventLabel,
  maxAttempts: number,
): DesiredNotification[] {
  const params = { ...label(event), amount: payout.amount, currency: payout.currency }
  if (payout.status === "succeeded") {
    // No time: paidAt is written again by every repeated webhook.
    return [{
      to: payout.sellerId.toString(), name: "seller:paid", type: "resalePaidOut", href: "/tickets?view=past", params,
    }]
  }
  // Before the last attempt the hourly job tries again. A refund Stripe
  // accepted and then failed is never sent again, whatever the count.
  if (payout.status === "failed" && (payout.stripeRefundId || (payout.failureCount ?? 0) >= maxAttempts)) {
    return [{
      to: "admins", name: "admin:failed", type: "adminResalePayoutFailed",
      href: `/dashboard/admin/events/${payout.eventId.toString()}`, action: true, params,
    }]
  }
  return []
}

// ---- Teams ----

export interface TeamMemberFacts {
  ownerId: Id
  userId?: Id | null
  invitedBy: Id
  email: string
  name?: string | null
  status: string
  inviteExpiresAt?: When
  acceptedAt?: When
  removedAt?: When
  updatedAt: Date
}

export function teamMemberNotifications(
  member: TeamMemberFacts,
  // The account with the invited email, if there is one.
  invitedUserId: string | null,
  names: { team: string, member: string },
  features: { primary: boolean },
  now: Date,
): DesiredNotification[] {
  // The team pages are closed while only resale is open.
  if (!features.primary) return []
  const params = { team: names.team, member: names.member }

  if (member.status === "invited") {
    if (!invitedUserId || !future(member.inviteExpiresAt, now)) return []
    return [{
      to: invitedUserId, name: "member:invited", type: "teamInvited", href: "/dashboard",
      // Sending the invite again brings it back up.
      at: member.updatedAt, action: true, dueAt: member.inviteExpiresAt,
      params: { ...params, deadlineAt: iso(member.inviteExpiresAt) },
    }]
  }
  if (member.status === "active") {
    const joined = { name: "team:joined", type: "teamJoined", href: "/dashboard/team", at: member.acceptedAt, params } as const
    return [{ ...joined, to: member.ownerId.toString() }, { ...joined, to: member.invitedBy.toString() }]
  }
  if (member.status === "removed" && member.userId) {
    return [{
      to: member.userId.toString(), name: "member:removed", type: "teamRemoved", href: "/dashboard",
      at: member.removedAt, params,
    }]
  }
  return []
}

// ---- TockCredit ----

export interface TockCreditFacts {
  // One price drop: a ticket type and its new price.
  drops: { key: string, event: EventLabel, amount: number, currency: string, earnedAt: Date }[]
  // Ready to use and running out within the reminder period.
  expiring: { amount: number, currency: string, expiresAt: Date }[]
}

export function tockCreditNotifications(
  userId: string,
  facts: TockCreditFacts,
  features: { primary: boolean },
): DesiredNotification[] {
  // Credit only buys new TicketTock tickets, which are closed.
  if (!features.primary) return []
  const byMonth = new Map<string, TockCreditFacts["expiring"][number]>()
  for (const credit of facts.expiring) {
    // One reminder a month, for everything that runs out in it.
    const key = `${credit.currency}:${credit.expiresAt.toISOString().slice(0, 7)}`
    const total = byMonth.get(key)
    byMonth.set(key, {
      currency: credit.currency,
      amount: credit.amount + (total?.amount ?? 0),
      expiresAt: total && total.expiresAt < credit.expiresAt ? total.expiresAt : credit.expiresAt,
    })
  }
  return [
    ...facts.drops.map((drop): DesiredNotification => ({
      to: userId, name: `customer:earned:${drop.key}`, type: "tockCreditEarned", href: "/account",
      at: drop.earnedAt, params: { ...label(drop.event), amount: drop.amount, currency: drop.currency },
    })),
    ...[...byMonth].map(([key, credit]): DesiredNotification => ({
      to: userId, name: `customer:expiring:${key}`, type: "tockCreditExpiring", href: "/account",
      params: { amount: credit.amount, currency: credit.currency, expiresAt: iso(credit.expiresAt) },
    })),
  ]
}

// ---- TockMission ----

export function referralNotifications(
  referral: { referrerId: Id, attributedAt: Date },
  features: { tockmission: boolean },
): DesiredNotification[] {
  if (!features.tockmission) return []
  return [{
    to: referral.referrerId.toString(), name: "referrer:joined", type: "referralJoined",
    href: "/tockmission", at: referral.attributedAt,
  }]
}

export interface ReferralEarningFacts {
  _id: Id
  currency: string
  amount: number
  reversedAmount: number
  releasedAt?: When
  heldByAdmin: boolean
  manuallyReversed: boolean
  reversals: { amount: number, createdAt: Date }[]
}

// A referrer's earnings that changed since `since`.
export function referralEarningNotifications(
  referrerId: string,
  earnings: ReferralEarningFacts[],
  features: { tockmission: boolean },
  since: Date,
): DesiredNotification[] {
  if (!features.tockmission) return []
  const base = { to: referrerId, href: "/tockmission" }
  const list: DesiredNotification[] = []

  // Earnings are released in batches: one notice for each.
  const batches = new Map<string, { at: Date, amount: number, currency: string }>()
  for (const earning of earnings) {
    const id = earning._id.toString()
    const net = Math.max(0, earning.amount - earning.reversedAmount)

    if (earning.releasedAt && earning.releasedAt >= since && !earning.heldByAdmin && net > 0) {
      const key = `${earning.releasedAt.getTime()}:${earning.currency}`
      const batch = batches.get(key)
      batches.set(key, {
        at: earning.releasedAt, currency: earning.currency, amount: net + (batch?.amount ?? 0),
      })
    }
    // The admin's reason stays internal.
    if (earning.heldByAdmin && net > 0) {
      list.push({
        ...base, name: `referrer:held:${id}`, type: "referralHeld",
        params: { amount: net, currency: earning.currency },
      })
    }
    // Small changes before the money was ready are not worth a notice.
    const last = earning.reversals.at(-1)
    if (last && last.amount > 0 && (earning.releasedAt || earning.manuallyReversed)) {
      list.push({
        ...base, name: `referrer:reversed:${id}`, type: "referralReversed", at: last.createdAt,
        params: { amount: last.amount, currency: earning.currency },
      })
    }
  }
  for (const [key, batch] of batches) {
    list.push({
      ...base, name: `referrer:available:${key}`, type: "referralAvailable", at: batch.at,
      params: { amount: batch.amount, currency: batch.currency },
    })
  }
  return list
}

export function referralPayoutNotifications(
  payout: { referrerId: Id, status: string, amount: number, currency: string, paidAt?: When },
  features: { tockmission: boolean },
): DesiredNotification[] {
  if (!features.tockmission || !["paid", "failed"].includes(payout.status)) return []
  const paid = payout.status === "paid"
  return [{
    to: payout.referrerId.toString(), name: "referrer:payout", type: paid ? "referralPaid" : "referralPayoutFailed",
    href: "/tockmission", at: paid ? payout.paidAt : null, params: { amount: payout.amount, currency: payout.currency },
  }]
}
