import type Stripe from "stripe"

import {
  dbConnect,
} from "@/lib/dbConnect"

import PromoterAccount from "@/models/PromoterAccount"
import {
  getGlobalPayoutRecipientStatus,
} from "./globalPayouts"

import type {
  CommerceCurrency,
} from "@/types/commerce"

type StripeV2Account =
  Stripe.V2.Core.Account

function getRequirementsByStatus(
  stripeAccount:
    StripeV2Account,
  status:
    | "currently_due"
    | "past_due",
) {
  return (
    stripeAccount
      .requirements
      ?.entries ??
    []
  )
    .filter(
      (entry) =>
        entry
          .minimum_deadline
          ?.status ===
        status,
    )
    .map(
      (entry) =>
        entry.description,
    )
    .filter(
      (
        description,
      ): description is string =>
        Boolean(
          description,
        ),
    )
}

export async function syncPromoterAccount(
  stripeAccount:
    StripeV2Account,
) {
  await dbConnect()

  const existing =
    await PromoterAccount.findOne({
      stripeConnectedAccountId:
        stripeAccount.id,
    })

  if (!existing) {
    throw new Error(
      "promoter_account_not_found",
    )
  }

  if (
    existing.payoutRoute ===
    "global_payouts"
  ) {
    return syncGlobalPayoutRecipient(
      existing,
      stripeAccount,
    )
  }

  const recipientCapabilities =
    stripeAccount
      .configuration
      ?.recipient
      ?.capabilities
      ?.stripe_balance

  const transferStatus =
    recipientCapabilities
      ?.stripe_transfers
      ?.status

  const payoutStatus =
    recipientCapabilities
      ?.payouts
      ?.status

  const accountClosed =
    Boolean(
      stripeAccount.closed,
    )

  const transfersEnabled =
    !accountClosed &&
    transferStatus ===
    "active"

  const payoutsEnabled =
    !accountClosed &&
    payoutStatus ===
    "active"

  const currentlyDue =
    getRequirementsByStatus(
      stripeAccount,
      "currently_due",
    )

  const pastDue =
    getRequirementsByStatus(
      stripeAccount,
      "past_due",
    )

  const detailsSubmitted =
    currentlyDue.length ===
    0 &&
    pastDue.length === 0

  const pendingVerification =
    transferStatus ===
      "pending" ||
      payoutStatus ===
      "pending"
      ? [
        "stripe_verification",
      ]
      : []

  const statusDetails = [
    ...(
      recipientCapabilities
        ?.stripe_transfers
        ?.status_details ??
      []
    ),
    ...(
      recipientCapabilities
        ?.payouts
        ?.status_details ??
      []
    ),
  ]

  const disabledReason =
    accountClosed
      ? "account_closed"
      : statusDetails
        .map(
          (detail) =>
            detail.code,
        )
        .find(Boolean) ??
      null

  const onboardingComplete =
    detailsSubmitted &&
    transfersEnabled &&
    payoutsEnabled

  existing.countryCode =
    stripeAccount.identity
      ?.country ??
    existing.countryCode

  existing.defaultCurrency =
    (
      stripeAccount.defaults
        ?.currency ??
      existing.defaultCurrency
    ).toUpperCase() as
    CommerceCurrency

  existing.detailsSubmitted =
    detailsSubmitted

  existing.transfersEnabled =
    transfersEnabled

  existing.payoutsEnabled =
    payoutsEnabled

  existing.chargesEnabled =
    false

  existing.requirementsCurrentlyDue =
    currentlyDue

  existing.requirementsPastDue =
    pastDue

  existing.requirementsPendingVerification =
    pendingVerification

  existing.disabledReason =
    disabledReason

  existing.lastSyncedAt =
    new Date()

  if (
    onboardingComplete &&
    !existing
      .onboardingCompletedAt
  ) {
    existing.onboardingCompletedAt =
      new Date()
  }

  if (!onboardingComplete) {
    existing.onboardingCompletedAt =
      null
  }

  await existing.save()

  return existing
}
/**
 * Global Payouts producers: ready once Stripe has activated the local
 * bank-payout capability and the producer has a bank account on file.
 * transfersEnabled always stays false, so the Connect settlement path
 * never tries to transfer to these accounts.
 */
async function syncGlobalPayoutRecipient(
  existing: InstanceType<
    typeof PromoterAccount
  >,
  stripeAccount:
    StripeV2Account,
) {
  const status =
    await getGlobalPayoutRecipientStatus(
      stripeAccount,
    )

  const accountClosed =
    Boolean(
      stripeAccount.closed,
    )

  const currentlyDue =
    getRequirementsByStatus(
      stripeAccount,
      "currently_due",
    )

  const pastDue =
    getRequirementsByStatus(
      stripeAccount,
      "past_due",
    )

  const detailsSubmitted =
    currentlyDue.length ===
    0 &&
    pastDue.length === 0

  const payoutsEnabled =
    !accountClosed &&
    status.payoutsEnabled

  existing.detailsSubmitted =
    detailsSubmitted
  existing.transfersEnabled =
    false
  existing.payoutsEnabled =
    payoutsEnabled
  existing.chargesEnabled =
    false
  existing.payoutMethodId =
    status.payoutMethodId
  existing.requirementsCurrentlyDue =
    currentlyDue
  existing.requirementsPastDue =
    pastDue
  existing.requirementsPendingVerification =
    status.bankCapabilityStatus ===
    "pending"
      ? [
        "stripe_verification",
      ]
      : []
  existing.disabledReason =
    accountClosed
      ? "account_closed"
      : status.disabledReason
  existing.lastSyncedAt =
    new Date()

  const onboardingComplete =
    detailsSubmitted &&
    payoutsEnabled

  if (
    onboardingComplete &&
    !existing.onboardingCompletedAt
  ) {
    existing.onboardingCompletedAt =
      new Date()
  }

  if (!onboardingComplete) {
    existing.onboardingCompletedAt =
      null
  }

  await existing.save()

  return existing
}
