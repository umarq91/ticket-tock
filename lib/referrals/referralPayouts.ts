// lib/referrals/referralPayouts.ts
//
// TockMission payouts. Referrers are paid with a Stripe transfer in USD to
// a Stripe Connect Express account; Stripe handles identity verification
// and the bank account during onboarding. A promoter reuses the connected
// account they already have for event payouts (PromoterAccount, keyed by
// user id); anyone else gets a payout-only (recipient) Express account.
//
// Withdrawals need at least US$20 available. Stripe's transfer/payout costs
// are absorbed by TicketTock, never taken from the referrer.

import "server-only"

import mongoose, { Types } from "mongoose"

import { syncPromoterAccount } from "@/lib/commerce/syncPromoterAccount"
import {
  SUPPORTED_PAYOUT_COUNTRIES,
  getPayoutRoute,
  getSupportedPayoutCurrencies,
} from "@/lib/commerce/payoutCurrencies"
import { dbConnect } from "@/lib/dbConnect"
import { TOCKMISSION_ENABLED } from "@/lib/features"
import { syncNotifications } from "@/lib/notifications/sync"
import { stripe } from "@/lib/stripe"
import PromoterAccount from "@/models/PromoterAccount"
import ReferralEarning from "@/models/ReferralEarning"
import ReferralPayout from "@/models/ReferralPayout"
import User from "@/models/User"

import {
  WithdrawalError,
  deriveEarningStatus,
  planWithdrawal,
} from "./balance"
import { TOCKMISSION_CONFIG } from "./config"

// Countries a referrer can be paid in: the Stripe Connect countries.
// (Global Payouts countries need outbound payments, not built for referrals.)
export function getReferralPayoutCountries(): string[] {
  return SUPPORTED_PAYOUT_COUNTRIES.filter((country) => getPayoutRoute(country) === "connect")
}

export class ReferralPayoutError extends Error {
  code: string
  status: number

  constructor(code: string, status: number) {
    super(code)
    this.name = "ReferralPayoutError"
    this.code = code
    this.status = status
  }
}

function getAppUrl() {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/+$/, "")

  if (!appUrl) {
    throw new Error("APP_URL_missing")
  }

  return appUrl
}

export interface ReferralPayoutAccountState {
  exists: boolean
  ready: boolean
  countryCode: string | null
  detailsSubmitted: boolean
  requirementsDue: number
  sharedWithPromoterPayouts: boolean
}

export async function getReferralPayoutAccountState(
  userId: string,
  { refresh = false }: { refresh?: boolean } = {},
): Promise<ReferralPayoutAccountState> {
  await dbConnect()

  let account = await PromoterAccount.findOne({ promoterId: userId })

  if (!account) {
    return {
      exists: false,
      ready: false,
      countryCode: null,
      detailsSubmitted: false,
      requirementsDue: 0,
      sharedWithPromoterPayouts: false,
    }
  }

  if (
    refresh &&
    !account.transfersEnabled &&
    (account.payoutRoute ?? "connect") === "connect"
  ) {
    try {
      const stripeAccount = await stripe.v2.core.accounts.retrieve(account.stripeConnectedAccountId, {
        include: ["configuration.recipient", "identity", "defaults", "requirements"],
      })

      await syncPromoterAccount(stripeAccount)
      account = (await PromoterAccount.findById(account._id)) ?? account
    } catch (error) {
      console.error("TockMission payout account refresh failed:", error)
    }
  }

  const user = await User.findById(userId).select("role").lean()

  const accountRoute = account.payoutRoute ?? "connect"

  return {
    exists: true,
    ready:
      accountRoute === "connect" &&
      account.detailsSubmitted &&
      account.transfersEnabled,
    countryCode: account.countryCode,
    detailsSubmitted: account.detailsSubmitted,
    requirementsDue: account.requirementsCurrentlyDue.length + account.requirementsPastDue.length,
    sharedWithPromoterPayouts: user?.role === "promoter",
  }
}

// Returns the Stripe-hosted onboarding (or update) link.
export async function createReferralAccountLink({
  userId,
  countryCode,
  flow,
}: {
  userId: string
  countryCode: string | null
  flow: "web" | "mobile"
}) {
  if (!TOCKMISSION_ENABLED) {
    throw new ReferralPayoutError("not_found", 404)
  }

  await dbConnect()

  const user = await User.findById(userId).select("name email accountStatus").lean()

  if (!user || user.accountStatus !== "active") {
    throw new ReferralPayoutError("access_denied", 403)
  }

  let account = await PromoterAccount.findOne({ promoterId: user._id })

  if (account && (account.payoutRoute ?? "connect") !== "connect") {
    throw new ReferralPayoutError("payout_country_not_supported", 422)
  }

  if (!account) {
    const country = (countryCode ?? "").trim().toUpperCase()

    if (!getReferralPayoutCountries().includes(country)) {
      throw new ReferralPayoutError("payout_country_not_supported", 422)
    }

    const currency = getSupportedPayoutCurrencies(country)[0]

    if (!currency) {
      throw new ReferralPayoutError("payout_country_not_supported", 422)
    }

    const stripeAccount = await stripe.v2.core.accounts.create(
      {
        display_name: user.name,
        contact_email: user.email,
        dashboard: "express",
        identity: { country: country.toLowerCase() },
        // Same set-up as promoter payout accounts: Stripe refuses
        // transfers-only accounts in some countries ("cannot request
        // stripe_transfers without ... card_payments"), so card payments is
        // requested too. TockMission never charges cards on these accounts.
        configuration: {
          merchant: {
            capabilities: {
              card_payments: { requested: true },
            },
          },
          recipient: {
            capabilities: {
              stripe_balance: {
                stripe_transfers: { requested: true },
              },
            },
          },
        },
        defaults: {
          currency: currency.toLowerCase(),
          responsibilities: {
            fees_collector: "application",
            losses_collector: "application",
          },
        },
        metadata: {
          promoterId: user._id.toString(),
          purpose: "tockmission",
        },
        include: ["configuration.merchant", "configuration.recipient", "identity", "requirements", "defaults"],
      },
      {
        idempotencyKey: `tockmission:${user._id}:connect-account-v2-merchant-recipient:${country.toLowerCase()}`,
      },
    )

    account = new PromoterAccount({
      promoterId: user._id,
      stripeConnectedAccountId: stripeAccount.id,
      countryCode: stripeAccount.identity?.country?.toUpperCase() ?? country,
      defaultCurrency: currency,
      detailsSubmitted: false,
      transfersEnabled: false,
      payoutsEnabled: false,
      chargesEnabled: false,
      requirementsCurrentlyDue: [],
      requirementsPastDue: [],
      requirementsPendingVerification: [],
      lastSyncedAt: new Date(),
      disabledReason: null,
      onboardingCompletedAt: null,
    })

    await account.save()
  }

  const appUrl = getAppUrl()
  const base = flow === "mobile" ? `${appUrl}/mobile/tockmission` : `${appUrl}/api/tockmission/connect`

  const accountLink = await stripe.v2.core.accountLinks.create({
    account: account.stripeConnectedAccountId,
    use_case: {
      type: "account_onboarding",
      account_onboarding: {
        configurations: ["merchant", "recipient"],
        refresh_url: `${base}/refresh`,
        return_url: `${base}/return`,
      },
    },
  })

  return accountLink.url
}

function statusAfter(earning: {
  amount: number
  reversedAmount: number
  paidAmount: number
  clawbackRecovered: number
  releasedAt: Date | null
  heldByAdmin: boolean
}) {
  return deriveEarningStatus({
    amount: earning.amount,
    reversedAmount: earning.reversedAmount,
    paidAmount: earning.paidAmount,
    clawbackRecovered: earning.clawbackRecovered,
    released: Boolean(earning.releasedAt),
    heldByAdmin: earning.heldByAdmin,
  })
}

async function applyAllocations(
  allocations: { earningId: Types.ObjectId; paidIncrease: number; clawbackIncrease: number }[],
  direction: 1 | -1,
  payoutId: Types.ObjectId,
  session: mongoose.ClientSession,
) {
  for (const allocation of allocations) {
    const earning = await ReferralEarning.findById(allocation.earningId).session(session)

    if (!earning) {
      throw new ReferralPayoutError("balance_changed", 409)
    }

    earning.paidAmount += direction * allocation.paidIncrease
    earning.clawbackRecovered += direction * allocation.clawbackIncrease

    if (direction === 1) {
      earning.payoutIds.push(payoutId)
    } else {
      earning.payoutIds = earning.payoutIds.filter((id) => !id.equals(payoutId))
    }

    earning.status = statusAfter(earning)
    await earning.save({ session })
  }
}

export async function withdrawReferralEarnings(userId: string) {
  if (!TOCKMISSION_ENABLED) {
    throw new ReferralPayoutError("not_found", 404)
  }

  await dbConnect()

  const accountState = await getReferralPayoutAccountState(userId, { refresh: true })

  if (!accountState.ready) {
    throw new ReferralPayoutError("payout_account_not_ready", 409)
  }

  const account = await PromoterAccount.findOne({ promoterId: userId })
    .select("stripeConnectedAccountId payoutRoute")
    .lean()

  if (!account) {
    throw new ReferralPayoutError("payout_account_not_ready", 409)
  }

  const databaseSession = await mongoose.startSession()
  let payoutId: Types.ObjectId | null = null
  let amount = 0

  try {
    await databaseSession.withTransaction(async () => {
      const earnings = await ReferralEarning.find({ referrerId: userId, releasedAt: { $ne: null } })
        .session(databaseSession)

      let plan

      try {
        plan = planWithdrawal(
          earnings.map((earning) => ({
            amount: earning.amount,
            reversedAmount: earning.reversedAmount,
            paidAmount: earning.paidAmount,
            clawbackRecovered: earning.clawbackRecovered,
            released: Boolean(earning.releasedAt),
            heldByAdmin: earning.heldByAdmin,
          })),
          TOCKMISSION_CONFIG.minimumWithdrawalUsdCents,
        )
      } catch (error) {
        if (error instanceof WithdrawalError) {
          throw new ReferralPayoutError(error.code, 422)
        }
        throw error
      }

      const allocations = plan.allocations.map((allocation) => ({
        earningId: earnings[allocation.earningIndex]._id,
        paidIncrease: allocation.paidIncrease,
        clawbackIncrease: allocation.clawbackIncrease,
      }))

      let payout

      try {
        ;[payout] = await ReferralPayout.create(
          [
            {
              referrerId: new Types.ObjectId(userId),
              currency: "USD",
              amount: plan.amount,
              clawbackRecovered: plan.clawbackRecovered,
              status: "processing",
              stripeConnectedAccountId: account.stripeConnectedAccountId,
              stripeTransferId: null,
              allocations,
              failureCode: null,
              paidAt: null,
            },
          ],
          { session: databaseSession },
        )
      } catch (error) {
        if ((error as { code?: number }).code === 11000) {
          throw new ReferralPayoutError("withdrawal_in_progress", 409)
        }
        throw error
      }

      await applyAllocations(allocations, 1, payout._id, databaseSession)

      payoutId = payout._id
      amount = plan.amount
    })
  } finally {
    await databaseSession.endSession()
  }

  if (!payoutId) {
    throw new ReferralPayoutError("withdrawal_failed", 500)
  }

  const finalPayoutId: Types.ObjectId = payoutId

  try {
    const transfer = await stripe.transfers.create(
      {
        amount,
        currency: TOCKMISSION_CONFIG.settlementCurrency.toLowerCase(),
        destination: account.stripeConnectedAccountId,
        description: "Ticket-Tock TockMission payout",
        metadata: {
          purpose: "tockmission",
          referralPayoutId: finalPayoutId.toString(),
          referrerId: userId,
        },
      },
      { idempotencyKey: `tockmission:payout:${finalPayoutId.toString()}` },
    )

    await ReferralPayout.updateOne(
      { _id: finalPayoutId },
      { $set: { status: "paid", stripeTransferId: transfer.id, paidAt: new Date() } },
    )

    await syncNotifications("referral_payout", finalPayoutId)

    return { payoutId: finalPayoutId.toString(), amount, status: "paid" as const }
  } catch (error) {
    console.error("TockMission transfer failed:", error)

    // Undo the allocation so the money is withdrawable again.
    const rollbackSession = await mongoose.startSession()

    try {
      await rollbackSession.withTransaction(async () => {
        const payout = await ReferralPayout.findById(finalPayoutId).session(rollbackSession)

        if (!payout || payout.status !== "processing") {
          return
        }

        await applyAllocations(payout.allocations, -1, payout._id, rollbackSession)

        payout.status = "failed"
        payout.failureCode =
          (error as { code?: string }).code ?? "transfer_failed"
        await payout.save({ session: rollbackSession })
      })
    } finally {
      await rollbackSession.endSession()
    }

    await syncNotifications("referral_payout", finalPayoutId)

    throw new ReferralPayoutError("transfer_failed", 502)
  }
}
