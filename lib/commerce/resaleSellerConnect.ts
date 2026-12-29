// Resale sellers are paid to a Stripe Connect Express account:
// Stripe collects their identity and bank details on its own pages, and
// TicketTock never sees them. A user who already has a payout account
// (PromoterAccount, one per user) reuses it.

import "server-only"

import { syncPromoterAccount } from "@/lib/commerce/syncPromoterAccount"
import { resaleCurrency } from "@/lib/commerce/resaleMarkets"
import { dbConnect } from "@/lib/dbConnect"
import { stripe } from "@/lib/stripe"
import PromoterAccount, { type IPromoterAccount } from "@/models/PromoterAccount"
import User from "@/models/User"

export class SellerConnectError extends Error {
  constructor(public readonly code: string, public readonly status: number) {
    super(code)
  }
}

export interface SellerConnectState {
  countryCode: string
  currency: string
  ready: boolean
  detailsSubmitted: boolean
  requirements: { currentlyDue: string[]; pastDue: string[]; pendingVerification: string[] }
  disabledReason: string | null
  lastSyncedAt: string | null
}

// Told to Stripe for the seller. A private seller has no website, and Stripe
// asks for one unless the account has both of these. 7922: ticket agencies.
const SELLER_CATEGORY = "7922"
const SELLER_DESCRIPTION = "Individual reselling their own event tickets on Ticket-Tock."

type AccountFacts = Pick<
  IPromoterAccount,
  "payoutRoute" | "detailsSubmitted" | "transfersEnabled" | "countryCode" | "defaultCurrency"
>

export function isConnectAccountReady(account: AccountFacts | null | undefined) {
  return Boolean(
    account &&
    (account.payoutRoute ?? "connect") === "connect" &&
    account.detailsSubmitted &&
    account.transfersEnabled &&
    account.defaultCurrency === resaleCurrency(account.countryCode),
  )
}

export async function getSellerConnectState(
  userId: string,
  { refresh = false }: { refresh?: boolean } = {},
): Promise<SellerConnectState | null> {
  await dbConnect()
  let account = await PromoterAccount.findOne({ promoterId: userId })
  if (!account || (account.payoutRoute ?? "connect") !== "connect" ||
      !resaleCurrency(account.countryCode)) {
    return null
  }
  if (refresh && !isConnectAccountReady(account)) {
    try {
      await syncPromoterAccount(
        await stripe.v2.core.accounts.retrieve(account.stripeConnectedAccountId, {
          include: ["configuration.recipient", "identity", "defaults", "requirements"],
        }),
      )
      account = (await PromoterAccount.findById(account._id)) ?? account
    } catch (error) {
      console.error("Resale payout account refresh failed:", error)
    }
  }
  return {
    countryCode: account.countryCode,
    currency: account.defaultCurrency,
    ready: isConnectAccountReady(account),
    detailsSubmitted: account.detailsSubmitted,
    requirements: {
      currentlyDue: account.requirementsCurrentlyDue ?? [],
      pastDue: account.requirementsPastDue ?? [],
      pendingVerification: account.requirementsPendingVerification ?? [],
    },
    disabledReason: account.disabledReason ?? null,
    lastSyncedAt: account.lastSyncedAt?.toISOString() ?? null,
  }
}

// Whether this seller can be paid in this currency: a finished Stripe
// account in that currency.
export async function sellerCanBePaidIn(userId: string, currency: string) {
  await dbConnect()
  const account = await PromoterAccount.findOne({ promoterId: userId }).lean()
  return isConnectAccountReady(account) && account?.defaultCurrency === currency
}

// Accounts opened before these details were sent: adds only what Stripe still
// asks for. Not for promoter accounts, which describe their own business. If it
// fails, the seller can still answer on Stripe's page.
async function fillMissingSellerProfile(accountId: string) {
  try {
    const account = await stripe.v2.core.accounts.retrieve(accountId, { include: ["requirements"] })
    if (account.metadata?.purpose !== "resale_seller") return
    const asked = new Set(account.requirements?.entries?.map(entry => entry.description))
    const category = asked.has("configuration.merchant.mcc")
    const website = asked.has("defaults.profile.business_url")
    if (!category && !website) return
    await stripe.v2.core.accounts.update(accountId, {
      ...(category && { configuration: { merchant: { mcc: SELLER_CATEGORY } } }),
      ...(website && { defaults: { profile: { product_description: SELLER_DESCRIPTION } } }),
      // Needed: without it Stripe saves the details but keeps asking for them.
      include: ["requirements"],
    })
  } catch (error) {
    console.error("Resale seller profile could not be filled in:", error)
  }
}

// The Stripe page where the seller enters their details. Creates the
// account the first time.
export async function createSellerConnectLink(userId: string, countryCode: string, source: "web" | "app" = "web") {
  const country = countryCode.trim().toUpperCase()
  const currency = resaleCurrency(country)
  if (!currency) {
    throw new SellerConnectError("payout_country_not_supported", 422)
  }
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "")
  if (!appUrl) throw new Error("APP_URL_missing")

  await dbConnect()
  const user = await User.findById(userId).select("name email accountStatus emailVerified").lean()
  if (user?.accountStatus !== "active") throw new SellerConnectError("access_denied", 403)
  if (!user.emailVerified) throw new SellerConnectError("email_verification_required", 403)

  let account = await PromoterAccount.findOne({ promoterId: userId })
  if (account && ((account.payoutRoute ?? "connect") !== "connect" ||
      account.countryCode.toUpperCase() !== country)) {
    throw new SellerConnectError("payout_country_locked", 409)
  }
  if (!account) {
    // Same set-up as the other payout accounts (lib/referrals/referralPayouts.ts):
    // some countries refuse transfers without card payments. Cards are never
    // charged on these accounts.
    const stripeAccount = await stripe.v2.core.accounts.create(
      {
        display_name: user.name,
        contact_email: user.email,
        dashboard: "express",
        identity: { country: country.toLowerCase() },
        configuration: {
          merchant: {
            mcc: SELLER_CATEGORY,
            capabilities: { card_payments: { requested: true } },
          },
          recipient: {
            capabilities: { stripe_balance: { stripe_transfers: { requested: true } } },
          },
        },
        defaults: {
          currency: currency.toLowerCase(),
          profile: { product_description: SELLER_DESCRIPTION },
          responsibilities: { fees_collector: "application", losses_collector: "application" },
        },
        metadata: { promoterId: userId, purpose: "resale_seller" },
        include: ["configuration.merchant", "configuration.recipient", "identity", "requirements", "defaults"],
      },
      { idempotencyKey: `resale-seller:${userId}:connect-account-v3:${country.toLowerCase()}` },
    )
    account = await PromoterAccount.create({
      promoterId: user._id,
      stripeConnectedAccountId: stripeAccount.id,
      countryCode: country,
      defaultCurrency: currency,
      lastSyncedAt: new Date(),
    })
  } else if (!isConnectAccountReady(account)) {
    await fillMissingSellerProfile(account.stripeConnectedAccountId)
  }

  const link = await stripe.v2.core.accountLinks.create({
    account: account.stripeConnectedAccountId,
    use_case: {
      type: "account_onboarding",
      account_onboarding: {
        configurations: ["merchant", "recipient"],
        refresh_url: `${appUrl}${source === "app" ? "/mobile/connect/refresh" : "/api/resale/connect/refresh"}`,
        return_url: `${appUrl}${source === "app" ? "/mobile/connect/return" : "/api/resale/connect/return"}`,
      },
    },
  })
  return link.url
}
