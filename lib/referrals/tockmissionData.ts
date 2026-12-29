// lib/referrals/tockmissionData.ts
//
// What the TockMission screens (web and app) and the admin page show.

import "server-only"

import { Types } from "mongoose"

import { dbConnect } from "@/lib/dbConnect"
import Event from "@/models/Event"
import Referral from "@/models/Referral"
import ReferralEarning from "@/models/ReferralEarning"
import ReferralPayout from "@/models/ReferralPayout"
import User from "@/models/User"

import { summarizeBalance } from "./balance"
import { TOCKMISSION_CONFIG } from "./config"
import { buildReferralLink } from "./referralCodes"
import {
  getReferralPayoutAccountState,
  getReferralPayoutCountries,
} from "./referralPayouts"
import { ensureReferralCode } from "./referralService"

function getEventTitle(content: unknown, locale: string) {
  const value = content as
    | Record<string, { title?: string | null } | null | undefined>
    | undefined

  const preferred = locale.startsWith("es") ? ["es", "en", "pt"] : locale.startsWith("pt") ? ["pt", "en", "es"] : ["en", "es", "pt"]

  for (const key of preferred) {
    const title = value?.[key]?.title

    if (title) {
      return title
    }
  }

  return null
}

function toBalanceInput(earning: {
  amount: number
  reversedAmount: number
  paidAmount: number
  clawbackRecovered: number
  releasedAt: Date | null
  heldByAdmin: boolean
}) {
  return {
    amount: earning.amount,
    reversedAmount: earning.reversedAmount,
    paidAmount: earning.paidAmount,
    clawbackRecovered: earning.clawbackRecovered,
    released: Boolean(earning.releasedAt),
    heldByAdmin: earning.heldByAdmin,
  }
}

export async function getTockMissionSummary(userId: string, locale = "es") {
  await dbConnect()

  const code = await ensureReferralCode(userId)
  const userObjectId = new Types.ObjectId(userId)

  const [referredCount, earnings, payouts, payoutAccount, user] = await Promise.all([
    Referral.countDocuments({ referrerId: userObjectId, kind: "user" }),
    ReferralEarning.find({ referrerId: userObjectId })
      .sort({ createdAt: -1 })
      .select("amount reversedAmount paidAmount clawbackRecovered releasedAt heldByAdmin status source eventId createdAt availableAt")
      .lean(),
    ReferralPayout.find({ referrerId: userObjectId })
      .sort({ createdAt: -1 })
      .limit(20)
      .select("amount status createdAt paidAt")
      .lean(),
    getReferralPayoutAccountState(userId, { refresh: true }),
    User.findById(userObjectId).select("role lifetimeZeroCommissionAt").lean(),
  ])

  const balance = summarizeBalance(
    earnings.map(toBalanceInput),
    TOCKMISSION_CONFIG.minimumWithdrawalUsdCents,
  )

  const recent = earnings.slice(0, 50)
  const eventIds = [...new Set(recent.map((earning) => earning.eventId.toString()))]
  const events = await Event.find({ _id: { $in: eventIds } }).select("content").lean()
  const titles = new Map(events.map((event) => [event._id.toString(), getEventTitle(event.content, locale)]))

  return {
    code,
    shareUrl: buildReferralLink(process.env.NEXT_PUBLIC_APP_URL || "https://tickettock.app", code),
    referredCount,
    currency: TOCKMISSION_CONFIG.settlementCurrency,
    rateBps: TOCKMISSION_CONFIG.referralRateBps,
    minimumWithdrawal: TOCKMISSION_CONFIG.minimumWithdrawalUsdCents,
    balance,
    canWithdraw:
      balance.canWithdraw &&
      payoutAccount.ready,
    payoutAccount,
    payoutCountries: getReferralPayoutCountries(),
    lifetimeZeroCommission: Boolean(user?.lifetimeZeroCommissionAt),
    isPromoter: user?.role === "promoter",
    history: recent.map((earning) => ({
      id: earning._id.toString(),
      createdAt: earning.createdAt.toISOString(),
      availableAt: earning.availableAt.toISOString(),
      source: earning.source,
      eventTitle: titles.get(earning.eventId.toString()) ?? null,
      amount: earning.amount,
      reversedAmount: earning.reversedAmount,
      status: earning.status,
      onHold: earning.heldByAdmin,
    })),
    payouts: payouts.map((payout) => ({
      id: payout._id.toString(),
      amount: payout.amount,
      status: payout.status,
      createdAt: payout.createdAt.toISOString(),
    })),
  }
}

export type TockMissionSummary = Awaited<ReturnType<typeof getTockMissionSummary>>

export async function getTockMissionAdminData() {
  await dbConnect()

  const [byReferrer, payoutsByReferrer, recentEarnings] = await Promise.all([
    ReferralEarning.aggregate<{
      _id: Types.ObjectId
      earned: number
      reversed: number
      paid: number
      count: number
      held: number
    }>([
      {
        $group: {
          _id: "$referrerId",
          earned: { $sum: "$amount" },
          reversed: { $sum: "$reversedAmount" },
          paid: { $sum: { $subtract: ["$paidAmount", "$clawbackRecovered"] } },
          count: { $sum: 1 },
          held: { $sum: { $cond: ["$heldByAdmin", 1, 0] } },
        },
      },
      { $sort: { earned: -1 } },
      { $limit: 200 },
    ]),
    ReferralPayout.aggregate<{ _id: Types.ObjectId; total: number; count: number }>([
      { $match: { status: "paid" } },
      { $group: { _id: "$referrerId", total: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
    ReferralEarning.find({})
      .sort({ createdAt: -1 })
      .limit(100)
      .select("referrerId orderId source amount reversedAmount paidAmount clawbackRecovered status heldByAdmin heldReason manuallyReversed availableAt createdAt breakdown")
      .lean(),
  ])

  const referrerIds = [
    ...new Set([
      ...byReferrer.map((row) => row._id.toString()),
      ...recentEarnings.map((earning) => earning.referrerId.toString()),
    ]),
  ]

  const [users, referralCounts] = await Promise.all([
    User.find({ _id: { $in: referrerIds } }).select("name email role referralCode lifetimeZeroCommissionAt").lean(),
    Referral.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { referrerId: { $in: referrerIds.map((id) => new Types.ObjectId(id)) } } },
      { $group: { _id: "$referrerId", count: { $sum: 1 } } },
    ]),
  ])

  const usersById = new Map(users.map((user) => [user._id.toString(), user]))
  const payoutsById = new Map(payoutsByReferrer.map((row) => [row._id.toString(), row]))
  const countsById = new Map(referralCounts.map((row) => [row._id.toString(), row.count]))

  return {
    referrers: byReferrer.map((row) => {
      const id = row._id.toString()
      const user = usersById.get(id)

      return {
        id,
        name: user?.name ?? "—",
        email: user?.email ?? "—",
        role: user?.role ?? "—",
        code: user?.referralCode ?? null,
        lifetimeZeroCommission: Boolean(user?.lifetimeZeroCommissionAt),
        referred: countsById.get(id) ?? 0,
        earnings: row.count,
        earned: row.earned,
        reversed: row.reversed,
        paid: row.paid,
        payouts: payoutsById.get(id)?.count ?? 0,
        held: row.held,
      }
    }),
    earnings: recentEarnings.map((earning) => ({
      id: earning._id.toString(),
      referrerName: usersById.get(earning.referrerId.toString())?.name ?? "—",
      orderId: earning.orderId.toString(),
      source: earning.source,
      amount: earning.amount,
      reversedAmount: earning.reversedAmount,
      status: earning.status,
      heldByAdmin: earning.heldByAdmin,
      heldReason: earning.heldReason,
      manuallyReversed: earning.manuallyReversed,
      availableAt: earning.availableAt.toISOString(),
      createdAt: earning.createdAt.toISOString(),
      breakdown: {
        orderCurrency: earning.breakdown.orderCurrency,
        gross: earning.breakdown.gross,
        serviceFee: earning.breakdown.serviceFee,
        serviceFeeSettlement: earning.breakdown.serviceFeeSettlement,
        processingFeeDeducted: earning.breakdown.processingFeeDeducted,
        tax: earning.breakdown.tax,
        netFee: earning.breakdown.netFee,
        partnerShare: earning.breakdown.partnerShare,
        base: earning.breakdown.base,
        rateBps: earning.breakdown.rateBps,
      },
    })),
  }
}
