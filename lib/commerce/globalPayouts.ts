// lib/commerce/globalPayouts.ts
//
// Stripe Global Payouts: paying producers in countries Connect can't reach
// (Mexico and Peru now; Brazil, Argentina and Colombia once Stripe enables
// those currencies). The producer is a v2 "recipient" Account that enters
// their own identity and bank details in Stripe's hosted form.
//
// Only used for countries listed in GLOBAL_PAYOUTS_COUNTRIES (off by
// default). See docs/GLOBAL_PAYOUTS_PLAN.md.

import "server-only"

import Stripe from "stripe"

import {
  assertStripeKeyAllowed,
} from "@/lib/deployment/environment"
import {
  stripe as defaultStripe,
} from "@/lib/stripe"

// The Global Payouts endpoints are on Stripe's preview API version.
export const GLOBAL_PAYOUTS_API_VERSION =
  "2026-10-28.preview"

// Live mode needs a restricted key for these APIs (full secret keys are
// refused). Sandbox secret keys work, so staging can use its normal key.
let globalPayoutsClient: Stripe | null =
  null

function getClient(): Stripe {
  const restrictedKey =
    process.env
      .STRIPE_GLOBAL_PAYOUTS_KEY
      ?.trim()

  if (!restrictedKey) {
    return defaultStripe
  }

  if (!globalPayoutsClient) {
    // On staging this refuses a live key, like the main Stripe client.
    assertStripeKeyAllowed(
      restrictedKey,
    )

    globalPayoutsClient =
      new Stripe(restrictedKey)
  }

  return globalPayoutsClient
}

type Json =
  Record<string, unknown>

async function call(
  method: "GET" | "POST",
  path: string,
  params?: Json,
  options: {
    idempotencyKey?: string
    stripeContext?: string
  } = {},
): Promise<Json> {
  const response =
    await getClient().rawRequest(
      method,
      path,
      params,
      {
        apiVersion:
          GLOBAL_PAYOUTS_API_VERSION,
        ...(options.idempotencyKey
          ? {
            idempotencyKey:
              options.idempotencyKey,
          }
          : {}),
        ...(options.stripeContext
          ? {
            additionalHeaders: {
              "Stripe-Context":
                options.stripeContext,
            },
          }
          : {}),
      },
    )

  return response as unknown as Json
}

function get(
  value: unknown,
  ...path: string[]
): unknown {
  let current: unknown =
    value

  for (const key of path) {
    if (
      !current ||
      typeof current !== "object"
    ) {
      return undefined
    }

    current =
      (current as Json)[key]
  }

  return current
}

export async function createGlobalPayoutRecipient({
  promoterId,
  name,
  email,
  countryCode,
  entityType = "individual",
}: {
  promoterId: string
  name: string
  email: string
  countryCode: string
  // Chosen by the promoter on the payout page; individual if not sent.
  entityType?: "individual" | "company"
}) {
  const country =
    countryCode.toLowerCase()

  const account =
    await call(
      "POST",
      "/v2/core/accounts",
      {
        contact_email:
          email,
        display_name:
          name,
        identity: {
          country,
          entity_type:
            entityType,
        },
        configuration: {
          recipient: {
            capabilities: {
              bank_accounts: {
                local: {
                  requested:
                    true,
                },
              },
            },
          },
        },
        metadata: {
          promoterId,
          payoutRoute:
            "global_payouts",
        },
        include: [
          "identity",
          "configuration.recipient",
          "requirements",
        ],
      },
      {
        idempotencyKey:
          `promoter:${promoterId}:global-payouts-recipient:${country}:${entityType}`,
      },
    )

  const id =
    get(account, "id")

  if (typeof id !== "string") {
    throw new Error(
      "global_payouts_recipient_create_failed",
    )
  }

  return id
}

export async function createGlobalPayoutOnboardingLink({
  accountId,
  returnUrl,
  refreshUrl,
}: {
  accountId: string
  returnUrl: string
  refreshUrl: string
}) {
  // Unlike Connect links, Global Payouts links take no "configurations"
  // field. Stripe only accepts "account_onboarding" until the form has been
  // completed once; after that, "account_update" reopens it.
  const linkFor = (
    type:
      | "account_onboarding"
      | "account_update",
  ) =>
    call(
      "POST",
      "/v2/core/account_links",
      {
        account:
          accountId,
        use_case: {
          type,
          [type]: {
            return_url:
              returnUrl,
            refresh_url:
              refreshUrl,
          },
        },
      },
    )

  let link: Json

  try {
    link =
      await linkFor(
        "account_onboarding",
      )
  } catch (error) {
    console.warn(
      "Global Payouts onboarding link refused, trying update link:",
      error instanceof Error
        ? error.message
        : error,
    )

    link =
      await linkFor(
        "account_update",
      )
  }

  const url =
    get(link, "url")

  if (typeof url !== "string") {
    throw new Error(
      "global_payouts_link_create_failed",
    )
  }

  return url
}

export interface GlobalPayoutRecipientStatus {
  bankCapabilityStatus:
    | string
    | null
  payoutMethodId:
    | string
    | null
  payoutsEnabled: boolean
  disabledReason:
    | string
    | null
}

/**
 * Reads the bank-payout capability from an Account the caller already
 * retrieved with configuration.recipient included, and looks up the
 * producer's bank account (payout method).
 */
export async function getGlobalPayoutRecipientStatus(
  retrievedAccount: unknown,
): Promise<GlobalPayoutRecipientStatus> {
  const accountId =
    get(retrievedAccount, "id")

  // The caller's copy comes from the SDK's default API version, which
  // doesn't include the bank-payout capabilities. Re-read the account on the
  // Global Payouts version.
  let account: unknown =
    retrievedAccount

  if (typeof accountId === "string") {
    try {
      account =
        await call(
          "GET",
          // rawRequest doesn't take params on GET, so the include list
          // goes in the query string.
          `/v2/core/accounts/${encodeURIComponent(accountId)}?${[
            "configuration.recipient",
            "requirements",
            "identity",
            "defaults",
          ]
            .map(
              (field, index) =>
                `include[${index}]=${encodeURIComponent(field)}`,
            )
            .join("&")}`,
        )
    } catch (error) {
      console.warn(
        "Global Payouts account re-read failed:",
        error instanceof Error
          ? error.message
          : error,
      )
    }
  }

  const capabilityNames =
    Object.keys(
      (get(
        account,
        "configuration",
        "recipient",
        "capabilities",
      ) as Json | undefined) ?? {},
    )

  const local =
    get(
      account,
      "configuration",
      "recipient",
      "capabilities",
      "bank_accounts",
      "local",
    )

  const status =
    get(local, "status")

  const bankCapabilityStatus =
    typeof status === "string"
      ? status
      : null

  const details =
    get(local, "status_details")

  const disabledReason =
    Array.isArray(details)
      ? (
        details
          .map((detail) =>
            get(detail, "code"),
          )
          .find(
            (code): code is string =>
              typeof code === "string",
          ) ?? null
      )
      : null

  let payoutMethodId:
    | string
    | null = null

  if (typeof accountId === "string") {
    try {
      const methods =
        await call(
          "GET",
          "/v2/money_management/payout_methods",
          undefined,
          {
            stripeContext:
              accountId,
          },
        )

      const list =
        get(methods, "data")

      if (Array.isArray(list)) {
        const usable =
          list.find(
            (method) =>
              get(method, "type") ===
                "bank_account" &&
              get(method, "restricted") !==
                true,
          )

        const id =
          get(usable, "id")

        payoutMethodId =
          typeof id === "string"
            ? id
            : null
      }
    } catch (error) {
      // Fall back to the account's default payout destination below.
      console.warn(
        "Global Payouts payout methods lookup failed:",
        error instanceof Error
          ? error.message
          : error,
      )
    }
  }

  if (!payoutMethodId) {
    const fallback =
      get(
        account,
        "configuration",
        "recipient",
        "default_outbound_destination",
        "id",
      )

    payoutMethodId =
      typeof fallback === "string"
        ? fallback
        : null
  }

  // Ids and statuses only, no personal or bank details.
  console.info(
    "Global Payouts recipient status:",
    JSON.stringify({
      accountId,
      bankCapabilityStatus,
      hasPayoutMethod:
        Boolean(payoutMethodId),
      capabilityNames,
      bankAccountCapabilities:
        Object.keys(
          (get(
            account,
            "configuration",
            "recipient",
            "capabilities",
            "bank_accounts",
          ) as Json | undefined) ?? {},
        ),
      disabledReason,
    }),
  )

  return {
    bankCapabilityStatus,
    payoutMethodId,
    payoutsEnabled:
      bankCapabilityStatus ===
        "active" &&
      Boolean(payoutMethodId),
    disabledReason,
  }
}

// --- Sending payouts (step 3) -----------------------------------------

let cachedFinancialAccountId:
  | string
  | null = null

/**
 * The Treasury financial account payouts are sent from. Uses
 * STRIPE_GLOBAL_PAYOUTS_FINANCIAL_ACCOUNT when set, otherwise the first
 * open USD financial account on the Stripe account.
 */
export async function getPayoutFinancialAccountId() {
  const configured =
    process.env
      .STRIPE_GLOBAL_PAYOUTS_FINANCIAL_ACCOUNT
      ?.trim()

  if (configured) {
    return configured
  }

  if (cachedFinancialAccountId) {
    return cachedFinancialAccountId
  }

  const list =
    await call(
      "GET",
      "/v2/money_management/financial_accounts",
    )

  const accounts =
    get(list, "data")

  const usable =
    Array.isArray(accounts)
      ? accounts.find(
        (account) =>
          get(account, "status") !==
            "closed" &&
          Object.keys(
            (get(
              account,
              "balance",
              "available",
            ) as Json | undefined) ?? {},
          ).includes("usd"),
      ) ??
        accounts.find(
          (account) =>
            get(account, "status") !==
            "closed",
        )
      : undefined

  const id =
    get(usable, "id")

  if (typeof id !== "string") {
    throw new Error(
      "global_payouts_financial_account_missing",
    )
  }

  cachedFinancialAccountId =
    id

  return id
}

export type OutboundPaymentState =
  | "processing"
  | "posted"
  | "failed"
  | "returned"
  | "canceled"
  | "unknown"

function toState(
  status: unknown,
): OutboundPaymentState {
  return status === "processing" ||
    status === "posted" ||
    status === "failed" ||
    status === "returned" ||
    status === "canceled"
    ? status
    : "unknown"
}

/**
 * Sends a producer's settlement to their bank. The money leaves TicketTock's
 * USD financial account and Stripe converts it to the payout currency.
 * The idempotency key makes a retry of the same attempt return the same
 * payment instead of paying twice.
 */
export async function createSettlementOutboundPayment({
  settlementId,
  settlementNumber,
  promoterId,
  recipientAccountId,
  payoutMethodId,
  amount,
  currency,
  idempotencyKey,
}: {
  settlementId: string
  settlementNumber: string
  promoterId: string
  recipientAccountId: string
  payoutMethodId: string
  amount: number
  currency: string
  idempotencyKey: string
}) {
  const financialAccountId =
    await getPayoutFinancialAccountId()

  const payment =
    await call(
      "POST",
      "/v2/money_management/outbound_payments",
      {
        from: {
          financial_account:
            financialAccountId,
          currency:
            "usd",
        },
        to: {
          recipient:
            recipientAccountId,
          payout_method:
            payoutMethodId,
        },
        amount: {
          value:
            amount,
          currency:
            currency.toLowerCase(),
        },
        description:
          `Ticket-Tock settlement ${settlementNumber}`,
        metadata: {
          settlementId,
          settlementNumber,
          promoterId,
        },
      },
      {
        idempotencyKey,
      },
    )

  const id =
    get(payment, "id")

  if (typeof id !== "string") {
    throw new Error(
      "global_payouts_outbound_payment_create_failed",
    )
  }

  return {
    id,
    state:
      toState(
        get(payment, "status"),
      ),
  }
}

export async function getOutboundPaymentState(
  outboundPaymentId: string,
) {
  const payment =
    await call(
      "GET",
      `/v2/money_management/outbound_payments/${encodeURIComponent(outboundPaymentId)}`,
    )

  const failureReason =
    get(
      payment,
      "status_details",
      "failed",
      "reason",
    ) ??
    get(
      payment,
      "status_details",
      "returned",
      "reason",
    )

  return {
    state:
      toState(
        get(payment, "status"),
      ),
    failureReason:
      typeof failureReason === "string"
        ? failureReason
        : null,
  }
}
