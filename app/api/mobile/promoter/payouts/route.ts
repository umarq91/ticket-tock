import {
  NextResponse,
} from "next/server"

import {
  getPayableCurrencies,
  getPayoutCountryOptions,
  getPayoutRoute,
} from "@/lib/commerce/payoutCurrencies"

import {
  syncPromoterAccount,
} from "@/lib/commerce/syncPromoterAccount"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  stripe,
} from "@/lib/stripe"

import PromoterAccount from "@/models/PromoterAccount"

export const runtime =
  "nodejs"

export const dynamic =
  "force-dynamic"

type PayoutConnectionState =
  | "not_connected"
  | "incomplete"
  | "action_required"
  | "pending_verification"
  | "ready"

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function GET(
  request:
    Request,
) {
  const user =
    await requireMobileUser(
      request,
    )

  if (!user) {
    return NextResponse.json(
      {
        ok:
          false,

        error: {
          code:
            "authentication_required",
        },
      },
      {
        status:
          401,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  if (
    user.role !==
      "promoter" &&
    user.role !==
      "admin"
  ) {
    return NextResponse.json(
      {
        ok:
          false,

        error: {
          code:
            "access_denied",
        },
      },
      {
        status:
          403,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  if (
    user.role ===
      "promoter" &&
    user.promoterStatus !==
      "approved"
  ) {
    return NextResponse.json(
      {
        ok:
          false,

        error: {
          code:
            "promoter_not_approved",
        },
      },
      {
        status:
          403,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  try {
    await dbConnect()

    let account =
      await PromoterAccount.findOne({
        promoterId:
          user.id,
      }).lean()


    // Accounts from the closed bank-transfer payouts have no Stripe account.
    if (
      account &&
      account.payoutRoute !==
      "manual_bank"
    ) {
      try {
        const stripeAccount =
          await stripe.v2.core.accounts.retrieve(
            account
              .stripeConnectedAccountId,
            {
              include: [
                "configuration.recipient",
                "identity",
                "defaults",
                "requirements",
                "future_requirements",
              ],
            },
          )

        if (
          !stripeAccount.closed
        ) {
          await syncPromoterAccount(
            stripeAccount,
          )

          account =
            await PromoterAccount.findOne({
              promoterId:
                user.id,
            }).lean()
        }
      } catch (error) {
        console.error(
          "Mobile payout account sync failed:",
          error,
        )
      }
    }

    // Global Payouts producers (Mexico, Peru, …) are paid by bank payout,
    // not a Connect transfer, so transfersEnabled is always false for them.
    const ready =
      Boolean(
        account
          ?.detailsSubmitted &&
        (
          account
            ?.payoutRoute ===
            "global_payouts"
              ? account
                ?.payoutsEnabled
              : account
                ?.transfersEnabled
        ),
      )

    const hasRequirements =
      Boolean(
        account &&
        (
          account
            .requirementsCurrentlyDue
            .length > 0 ||
          account
            .requirementsPastDue
            .length > 0
        ),
      )

    const hasPendingVerification =
      Boolean(
        account &&
        account
          .requirementsPendingVerification
          .length > 0,
      )

    const connectionState:
      PayoutConnectionState =
      !account
        ? "not_connected"
        : hasRequirements ||
          Boolean(
            account
              .disabledReason,
          )
          ? "action_required"
          : hasPendingVerification
            ? "pending_verification"
            : ready
              ? "ready"
              : "incomplete"

    const configuredCountry =
      (
        account
          ?.countryCode ??
        process.env
          .STRIPE_CONNECT_DEFAULT_COUNTRY ??
        "MX"
      ).toUpperCase()

    const supportedCountry =
      getPayoutRoute(
        configuredCountry,
      )
        ? configuredCountry
        : "MX"

    const availableCurrencies =
      getPayableCurrencies(
        supportedCountry,
      )

    const defaultCurrency =
      account
        ?.defaultCurrency ??
      availableCurrencies[0] ??
      "MXN"

    return NextResponse.json(
      {
        ok:
          true,

        payout: {
          connectionState,

          connected:
            Boolean(
              account,
            ),

          ready,

          countryCode:
            supportedCountry,

          defaultCurrency,

          currencyLocked:
            Boolean(
              account,
            ),

          availableCurrencies,

          // Includes Global Payouts countries when switched on.
          supportedCountries:
            getPayoutCountryOptions().map(
              (option) =>
                option.code,
            ),

          countryOptions:
            getPayoutCountryOptions(),

          payoutRoute:
            account
              ?.payoutRoute ??
            getPayoutRoute(
              supportedCountry,
            ),

          requirements: {
            currentlyDue:
              account
                ?.requirementsCurrentlyDue ??
              [],

            pastDue:
              account
                ?.requirementsPastDue ??
              [],

            pendingVerification:
              account
                ?.requirementsPendingVerification ??
              [],
          },

          disabledReason:
            account
              ?.disabledReason ??
            null,

          lastSyncedAt:
            account
              ?.lastSyncedAt
              ?.toISOString() ??
            null,
        },
      },
      {
        status:
          200,

        headers:
          mobileCorsHeaders,
      },
    )
  } catch (error) {
    console.error(
      "Loading mobile payout account failed:",
      error,
    )

    return NextResponse.json(
      {
        ok:
          false,

        error: {
          code:
            "payout_account_load_failed",
        },
      },
      {
        status:
          500,

        headers:
          mobileCorsHeaders,
      },
    )
  }
}