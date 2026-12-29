import {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  stripe,
} from "@/lib/stripe"
import PromoterAccount from "@/models/PromoterAccount"
import User from "@/models/User"
import {
  COMMERCE_CURRENCIES,
  type CommerceCurrency,
} from "@/types/commerce"
import {
  createGlobalPayoutOnboardingLink,
  createGlobalPayoutRecipient,
} from "./globalPayouts"
import {
  getPayableCurrencies,
  getPayoutRoute,
} from "./payoutCurrencies"

interface CreatePromoterAccountLinkParams {
  promoterId: string

  // A Connect country, or a Global Payouts country that is switched on.
  countryCode:
  string

  currency:
  CommerceCurrency

  flow?:
  | "web"
  | "mobile"

  // Global Payouts recipients: individual (default) or company.
  entityType?:
  | "individual"
  | "company"
}

export class ConnectAccountError extends Error {
  code: string
  status: number

  constructor(
    code: string,
    status: number,
  ) {
    super(code)

    this.name =
      "ConnectAccountError"
    this.code =
      code
    this.status =
      status
  }
}

export async function createPromoterAccountLink({

  promoterId,

  countryCode,

  currency,

  flow = "web",

  entityType,

}: CreatePromoterAccountLinkParams) {
  if (
    !Types.ObjectId.isValid(
      promoterId,
    )
  ) {
    throw new Error(
      "invalid_promoter_id",
    )
  }

  if (
    !COMMERCE_CURRENCIES.includes(
      currency,
    )
  ) {
    throw new ConnectAccountError(
      "unsupported_payout_currency",
      422,
    )
  }

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL || "";

  const normalizedAppUrl =
    appUrl.replace(
      /\/+$/,
      "",
    )

  if (!appUrl) {
    throw new Error(
      "APP_URL_missing",
    )
  }

  await dbConnect()

  const user =
    await User.findById(
      promoterId,
    )
      .select(
        "name email role promoterStatus",
      )
      .lean()

  if (!user) {
    throw new Error(
      "promoter_not_found",
    )
  }

  if (
    user.role !==
    "promoter" &&
    user.role !== "admin"
  ) {
    throw new Error(
      "promoter_access_required",
    )
  }

  if (
    user.role ===
    "promoter" &&
    user.promoterStatus !==
    "approved"
  ) {
    throw new Error(
      "promoter_not_approved",
    )
  }

  let promoterAccount =
    await PromoterAccount.findOne({
      promoterId:
        user._id,
    })

  const requestedCountryCode =
    countryCode.toUpperCase()

  const effectiveCountryCode =
    (
      promoterAccount
        ?.countryCode ??
      requestedCountryCode
    ).toUpperCase()

  if (
    promoterAccount &&
    effectiveCountryCode !==
    requestedCountryCode
  ) {
    throw new ConnectAccountError(
      "payout_country_locked",
      409,
    )
  }

  const payoutRoute =
    getPayoutRoute(
      effectiveCountryCode,
    )

  if (!payoutRoute) {
    throw new ConnectAccountError(
      "payout_country_not_supported",
      422,
    )
  }

  if (
    promoterAccount &&
    (promoterAccount.payoutRoute ?? "connect") !==
    payoutRoute
  ) {
    throw new ConnectAccountError(
      "payout_country_locked",
      409,
    )
  }

  const supportedCurrencies =
    getPayableCurrencies(
      effectiveCountryCode,
    )

  if (
    !supportedCurrencies.includes(
      currency,
    )
  ) {
    throw new ConnectAccountError(
      "payout_currency_not_supported_for_country",
      422,
    )
  }

  if (
    !promoterAccount &&
    payoutRoute ===
    "global_payouts"
  ) {
    const recipientId =
      await createGlobalPayoutRecipient({
        promoterId:
          user._id.toString(),
        name:
          user.name,
        email:
          user.email,
        countryCode:
          effectiveCountryCode,
        entityType,
      })

    promoterAccount =
      new PromoterAccount({
        promoterId:
          user._id,
        stripeConnectedAccountId:
          recipientId,
        countryCode:
          effectiveCountryCode,
        defaultCurrency:
          currency,
        payoutRoute:
          "global_payouts",
        payoutMethodId:
          null,
        detailsSubmitted:
          false,
        transfersEnabled:
          false,
        payoutsEnabled:
          false,
        chargesEnabled:
          false,
        requirementsCurrentlyDue:
          [],
        requirementsPastDue:
          [],
        requirementsPendingVerification:
          [],
        lastSyncedAt:
          new Date(),
        disabledReason:
          null,
        onboardingCompletedAt:
          null,
      })

    await promoterAccount.save()
  }

  if (!promoterAccount) {
    const stripeAccount =
      await stripe.v2.core.accounts.create(
        {
          display_name:
            user.name,

          contact_email:
            user.email,

          dashboard:
            "express",

          identity: {
            country:
              effectiveCountryCode.toLowerCase(),
          },

          configuration: {
            merchant: {
              capabilities: {
                card_payments: {
                  requested:
                    true,
                },
              },
            },

            recipient: {
              capabilities: {
                stripe_balance: {
                  stripe_transfers: {
                    requested:
                      true,
                  },
                },
              },
            },
          },

          defaults: {
            currency:
              currency.toLowerCase(),

            responsibilities: {
              fees_collector:
                "application",

              losses_collector:
                "application",
            },
          },

          metadata: {
            promoterId:
              user._id.toString(),
          },

          include: [
            "configuration.merchant",
            "configuration.recipient",
            "identity",
            "requirements",
            "defaults",
          ],
        },
        {
          idempotencyKey:
            `promoter:${user._id}:connect-account-v2-merchant:${effectiveCountryCode.toLowerCase()}:${currency.toLowerCase()}`,
        },
      )

    promoterAccount =
      new PromoterAccount({
        promoterId:
          user._id,

        stripeConnectedAccountId:
          stripeAccount.id,

        countryCode:
          stripeAccount.identity
            ?.country ??
          effectiveCountryCode,

        defaultCurrency:
          currency,

        detailsSubmitted:
          false,

        transfersEnabled:
          false,

        payoutsEnabled:
          false,

        chargesEnabled:
          false,

        requirementsCurrentlyDue:
          [],

        requirementsPastDue:
          [],

        requirementsPendingVerification:
          [],

        lastSyncedAt:
          new Date(),

        disabledReason:
          null,

        onboardingCompletedAt:
          null,
      })

    await promoterAccount.save()
  }

  if (
    promoterAccount.defaultCurrency !==
    currency
  ) {
    throw new ConnectAccountError(
      "payout_currency_locked",
      409,
    )
  }

  const refreshUrl =
    flow === "mobile"
      ? `${normalizedAppUrl}/mobile/connect/refresh`
      : `${normalizedAppUrl}/api/promoter/connect/refresh`

  const returnUrl =
    flow === "mobile"
      ? `${normalizedAppUrl}/mobile/connect/return`
      : `${normalizedAppUrl}/api/promoter/connect/return`

  if (
    promoterAccount.payoutRoute ===
    "global_payouts"
  ) {
    return createGlobalPayoutOnboardingLink({
      accountId:
        promoterAccount
          .stripeConnectedAccountId,
      returnUrl,
      refreshUrl,
    })
  }

  const accountLink =
    await stripe.v2.core.accountLinks.create({

      account:
        promoterAccount
          .stripeConnectedAccountId,

      use_case: {

        type:
          "account_onboarding",

        account_onboarding: {

          configurations: [
            "merchant",
            "recipient",
          ],

          refresh_url:
            refreshUrl,

          return_url:
            returnUrl,

        },

      },

    })

  return accountLink.url
}