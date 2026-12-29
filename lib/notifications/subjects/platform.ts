// lib/notifications/subjects/platform.ts
//
// Loads TicketTock's own records for the rules in ./platformRules.ts.
import "server-only"

import type { Types } from "mongoose"

import { isRefundReplaced } from "@/lib/commerce/approvedRefund"
import { RESELLER_PAYOUT_MAX_ATTEMPTS } from "@/lib/commerce/resellerPayoutRetry"
import { PRIMARY_TICKETING_ENABLED, TOCKMISSION_ENABLED } from "@/lib/features"
import { STALE_NEWS_MS } from "@/lib/notifications/plan"
import type { Subject } from "@/lib/notifications/subjects"
import {
  adjustmentNotifications,
  DISPUTE_NEEDS_ANSWER,
  earlyPayoutNotifications,
  eventNotifications,
  parseRescheduleSubjectId,
  promoterNotifications,
  referralEarningNotifications,
  referralNotifications,
  referralPayoutNotifications,
  repaymentNotifications,
  resaleSaleNotifications,
  rescheduleNotifications,
  resellerPayoutNotifications,
  settlementNotifications,
  teamMemberNotifications,
  ticketDisputeNotifications,
  ticketOrderNotifications,
  ticketRefundNotifications,
  tockCreditNotifications,
  type TockCreditFacts,
} from "@/lib/notifications/subjects/platformRules"
import { CREDIT_REMINDER_DAYS } from "@/lib/pricing/tockCreditRules"
import { getCreditEntries, isSpendable } from "@/lib/pricing/tockCreditSpending"
import BalanceRepayment from "@/models/BalanceRepayment"
import EarlyPayoutRequest from "@/models/EarlyPayoutRequest"
import Event, { type IEvent } from "@/models/Event"
import LedgerEntry from "@/models/LedgerEntry"
import Order from "@/models/Order"
import PromoterAccount from "@/models/PromoterAccount"
import PromoterTeam from "@/models/PromoterTeam"
import PromoterTeamMember from "@/models/PromoterTeamMember"
import Referral from "@/models/Referral"
import ReferralEarning from "@/models/ReferralEarning"
import ReferralPayout from "@/models/ReferralPayout"
import ResaleOrder from "@/models/ResaleOrder"
import ResellerPayout from "@/models/ResellerPayout"
import Settlement from "@/models/Settlement"
import StripeDispute from "@/models/StripeDispute"
import Ticket from "@/models/Ticket"
import TicketRefund from "@/models/TicketRefund"
import TockCredit from "@/models/TockCredit"
import User from "@/models/User"

type Id = { toString(): string }

const DAY = 24 * 60 * 60 * 1000
const features = { primary: PRIMARY_TICKETING_ENABLED, tockmission: TOCKMISSION_ENABLED }
const ids = (rows: { _id: Id }[]) => rows.map(row => row._id.toString())
const recently = (now: Date) => new Date(now.getTime() - STALE_NEWS_MS)
// News only: nothing here waits for anyone.
const none = async () => []

const EVENT_LABEL = "content.es.title content.en.title content.pt.title sourceLocale timezone startsAt status"

function eventLabel(event: Pick<IEvent, "content" | "sourceLocale" | "timezone"> | null) {
  const { es, en, pt } = event?.content ?? {}
  const own = event?.sourceLocale === "en" ? en : event?.sourceLocale === "pt-BR" ? pt : es
  return {
    name: own?.title ?? es?.title ?? en?.title ?? pt?.title ?? "Ticket-Tock",
    timeZone: event?.timezone || "America/Mexico_City",
  }
}

const findEvent = (id: Id) => Event.findById(id).select(EVENT_LABEL).lean()

async function userName(id: Id) {
  return (await User.findById(id).select("name").lean())?.name ?? ""
}

const HOLDING = ["active", "listed_for_resale", "refund_requested", "refund_pending", "disputed"] as const

// Everyone with a ticket, fans who bought on resale included. After a
// cancellation the refunds change their tickets, so those count too.
async function ticketHolders(eventId: Types.ObjectId, refundedSince?: Date) {
  const holders = await Ticket.distinct("customerId", {
    eventId,
    ...(refundedSince
      ? { $or: [{ status: { $in: HOLDING } }, { status: "refunded", refundedAt: { $gte: refundedSince } }] }
      : { status: { $in: HOLDING } }),
  })
  return holders.map(String)
}

export const platformSubjects = {
  event: {
    async describe(id, now) {
      const event = await Event.findById(id).select([
        EVENT_LABEL, "promoterId submittedAt publishedAt reviewedAt reviewedBy rejectionReason",
        "cancelledAt cancelledBy cancellationReason cancellationRequestedAt cancellationRequestReason",
      ].join(" ")).lean()
      if (!event) return []
      // Older than this is no longer announced, so there is no need to look.
      const justCancelled = event.status === "cancelled" && event.cancelledAt && event.cancelledAt >= recently(now)
      const holders = justCancelled ? await ticketHolders(event._id, event.cancelledAt ?? undefined) : []
      return eventNotifications(event, eventLabel(event), holders, features, now)
    },
    async active(now, limit) {
      const statuses: IEvent["status"][] = features.primary ? ["pending_review", "rejected"] : ["pending_review"]
      return ids(await Event.find({
        $or: [
          { status: { $in: statuses }, startsAt: { $gt: now } },
          { cancellationRequestedAt: { $ne: null } },
        ],
      }).select("_id").limit(limit).lean())
    },
  },

  // Its id is made by rescheduleSubjectId.
  event_reschedule: {
    async describe(id) {
      const change = parseRescheduleSubjectId(id)
      if (!change) return []
      const event = await Event.findById(change.eventId).select(`${EVENT_LABEL} promoterId`).lean()
      return event
        ? rescheduleNotifications(event, change.startsAt, eventLabel(event), await ticketHolders(event._id), features)
        : []
    },
    active: none,
  },

  ticket_order: {
    async describe(id) {
      const order = await Order.findById(id)
        .select("customerId promoterId eventId paidAt subtotal currency items.quantity").lean()
      if (!order) return []
      const event = await findEvent(order.eventId)
      return ticketOrderNotifications(order, { ...eventLabel(event), cancelled: event?.status === "cancelled" })
    },
    active: none,
  },

  ticket_refund: {
    async describe(id, now) {
      const refund = await TicketRefund.findById(id).lean()
      if (!refund) return []
      const [event, replacement] = await Promise.all([
        findEvent(refund.eventId),
        refund.failedAt
          ? isRefundReplaced(refund)
          : null,
      ])
      return ticketRefundNotifications(
        refund, { ...eventLabel(event), startsAt: event?.startsAt ?? null }, Boolean(replacement), now,
      )
    },
    async active(_now, limit) {
      return ids(await TicketRefund.find({ status: { $in: ["requested", "failed"] } })
        .select("_id").sort({ _id: -1 }).limit(limit).lean())
    },
  },

  // By Stripe's id ("dp_…"), which is what the webhook has.
  stripe_dispute: {
    async describe(id) {
      const dispute = await StripeDispute.findOne({ stripeDisputeId: id }).lean()
      return dispute ? ticketDisputeNotifications(dispute, eventLabel(await findEvent(dispute.eventId))) : []
    },
    async active(_now, limit) {
      const rows = await StripeDispute.find({ status: { $in: DISPUTE_NEEDS_ANSWER } })
        .select("stripeDisputeId").sort({ _id: -1 }).limit(limit).lean()
      return rows.map(row => row.stripeDisputeId)
    },
  },

  // By promoter: see earlyPayoutNotifications.
  early_payout: {
    async describe(promoterId, now) {
      const [requests, name] = await Promise.all([
        EarlyPayoutRequest.find({
          promoterId,
          $or: [{ status: { $in: ["requested", "processing"] } }, { updatedAt: { $gte: recently(now) } }],
        }).select("-ledgerEntryIds").lean(),
        userName(promoterId),
      ])
      return earlyPayoutNotifications(requests, { id: promoterId, name })
    },
    async active(_now, limit) {
      const promoters = await EarlyPayoutRequest.distinct("promoterId", {
        $or: [
          { status: "requested" },
          { status: "processing", failureReason: { $ne: null }, settlementId: null },
        ],
      })
      return promoters.slice(0, limit).map(String)
    },
  },

  settlement: {
    async describe(id) {
      const settlement = await Settlement.findById(id)
        .select("promoterId settlementNumber currency transferAmount status failureCode transferredAt").lean()
      if (!settlement) return []
      const [account, name] = await Promise.all([
        PromoterAccount.findOne({ promoterId: settlement.promoterId })
          .select("payoutRoute transfersEnabled payoutsEnabled payoutMethodId").lean(),
        userName(settlement.promoterId),
      ])
      // Same test as createSettlement and the payouts page.
      const accountReady = account?.payoutRoute === "global_payouts"
        ? Boolean(account.payoutsEnabled && account.payoutMethodId)
        : Boolean(account?.transfersEnabled)
      return settlementNotifications(settlement, { name, accountReady })
    },
    async active(_now, limit) {
      return ids(await Settlement.find({ status: "failed" })
        .select("_id").sort({ _id: -1 }).limit(limit).lean())
    },
  },

  // Only an admin's manual changes to a promoter's balance.
  balance_adjustment: {
    async describe(id) {
      const entry = await LedgerEntry.findById(id).select("promoterId type amount currency createdAt").lean()
      return entry ? adjustmentNotifications(entry) : []
    },
    active: none,
  },

  balance_repayment: {
    async describe(id) {
      const repayment = await BalanceRepayment.findById(id)
        .select("promoterId amount currency status paidAt").lean()
      return repayment ? repaymentNotifications(repayment) : []
    },
    active: none,
  },

  promoter: {
    async describe(id) {
      const user = await User.findById(id).select("name role promoterStatus createdAt updatedAt").lean()
      return user ? promoterNotifications(user, features) : []
    },
    async active(_now, limit) {
      if (!features.primary) return []
      return ids(await User.find({ role: "promoter", promoterStatus: "pending", accountStatus: "active" })
        .select("_id").limit(limit).lean())
    },
  },

  resale_sale: {
    async describe(id) {
      const order = await ResaleOrder.findById(id).lean()
      if (!order) return []
      const [event, payout] = await Promise.all([
        findEvent(order.eventId),
        ResellerPayout.findOne({ resaleOrderId: order._id }).select("status").lean(),
      ])
      return resaleSaleNotifications(order, eventLabel(event), payout?.status === "cancelled")
    },
    active: none,
  },

  reseller_payout: {
    async describe(id) {
      const payout = await ResellerPayout.findById(id)
        .select("eventId sellerId currency amount status stripeRefundId failureCount").lean()
      return payout
        ? resellerPayoutNotifications(payout, eventLabel(await findEvent(payout.eventId)), RESELLER_PAYOUT_MAX_ATTEMPTS)
        : []
    },
    async active(_now, limit) {
      return ids(await ResellerPayout.find({ status: "failed" })
        .select("_id").sort({ _id: -1 }).limit(limit).lean())
    },
  },

  team_member: {
    async describe(id, now) {
      const member = await PromoterTeamMember.findById(id).lean()
      if (!member || !features.primary) return []
      const [team, owner, person] = await Promise.all([
        PromoterTeam.findOne({ ownerId: member.ownerId }).select("name").lean(),
        userName(member.ownerId),
        member.userId
          ? User.findById(member.userId).select("name accountStatus").lean()
          : User.findOne({ email: member.email }).select("name accountStatus").lean(),
      ])
      return teamMemberNotifications(
        member,
        person?.accountStatus === "active" ? person._id.toString() : null,
        { team: team?.name ?? owner, member: person?.name || member.name || member.email },
        features,
        now,
      )
    },
    // Also finds people who signed up after they were invited.
    async active(now, limit) {
      if (!features.primary) return []
      return ids(await PromoterTeamMember.find({
        inviteTokenHash: { $type: "string" }, status: "invited", inviteExpiresAt: { $gt: now },
      }).select("_id").limit(limit).lean())
    },
  },

  // By customer.
  tock_credit: {
    async describe(userId, now) {
      if (!features.primary) return []
      const [earned, entries] = await Promise.all([
        TockCredit.find({ userId, createdAt: { $gte: recently(now) } })
          .select("eventId ticketTierId coveredDownTo amount currency createdAt").lean(),
        getCreditEntries(userId),
      ])
      const events = earned.length
        ? await Event.find({ _id: { $in: earned.map(credit => credit.eventId) } }).select(EVENT_LABEL).lean()
        : []
      const drops = new Map<string, TockCreditFacts["drops"][number]>()
      for (const credit of earned) {
        const key = `${credit.ticketTierId}:${credit.coveredDownTo}`
        const event = events.find(item => item._id.equals(credit.eventId)) ?? null
        const drop = drops.get(key) ??
          { key, event: eventLabel(event), amount: 0, currency: credit.currency, earnedAt: credit.createdAt }
        drops.set(key, { ...drop, amount: drop.amount + credit.amount })
      }
      const reminderUntil = new Date(now.getTime() + CREDIT_REMINDER_DAYS * DAY)
      const expiring = entries
        .filter(entry => isSpendable(entry, now) && entry.expiresAt <= reminderUntil)
        .map(entry => ({ amount: entry.remaining, currency: entry.currency, expiresAt: entry.expiresAt }))
      return tockCreditNotifications(userId, { drops: [...drops.values()], expiring }, features)
    },
    active: none,
  },

  referral: {
    async describe(id) {
      const referral = await Referral.findById(id).select("referrerId attributedAt").lean()
      return referral ? referralNotifications(referral, features) : []
    },
    active: none,
  },

  // By referrer.
  referral_earnings: {
    async describe(referrerId, now) {
      if (!features.tockmission) return []
      const since = recently(now)
      const earnings = await ReferralEarning.find({
        referrerId, $or: [{ releasedAt: { $gte: since } }, { updatedAt: { $gte: since } }],
      }).select("currency amount reversedAmount releasedAt heldByAdmin manuallyReversed reversals").lean()
      return referralEarningNotifications(referrerId, earnings, features, since)
    },
    active: none,
  },

  referral_payout: {
    async describe(id) {
      const payout = await ReferralPayout.findById(id).select("referrerId status amount currency paidAt").lean()
      return payout ? referralPayoutNotifications(payout, features) : []
    },
    active: none,
  },
} satisfies Record<string, Subject>
