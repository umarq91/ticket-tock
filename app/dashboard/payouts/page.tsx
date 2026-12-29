import type {
  Metadata,
} from "next"
import {
  redirect,
} from "next/navigation"
import {
  BadgeCheck,
  Clock3,
} from "lucide-react"
import {
  getTranslations,
} from "next-intl/server"

import {
  ConnectPayoutAccount,
} from "@/components/promoter/ConnectPayoutAccount"
import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
  dbConnect,
} from "@/lib/dbConnect"
import PromoterAccount from "@/models/PromoterAccount"
import { Handoff } from "@/components/motion"
import { DetailsGroup, DetailsRow, Page, PageHeader } from "@/components/ui/Page"
import { getPayableCurrencies, getPayoutCountryOptions, getPayoutRoute } from "@/lib/commerce/payoutCurrencies"
export const dynamic =
  "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "PayoutsPage",
    )

  return {
    title:
      t("metadata.title"),

    description:
      t(
        "metadata.description",
      ),

    robots: {
      index: false,
      follow: false,
    },
  }
}

interface PayoutsPageProps {
  searchParams: Promise<{
    connect?: string
  }>
}

type PayoutConnectionState =
  | "not_connected"
  | "incomplete"
  | "action_required"
  | "pending_verification"
  | "ready"

export default async function PayoutsPage({
  searchParams,
}: PayoutsPageProps) {

  const [
    user,
    t,
    { connect },
  ] = await Promise.all([
    requireCurrentUser(),
    getTranslations(
      "PayoutsPage",
    ),
    searchParams,
  ])

  if (
    user.role !==
    "promoter" &&
    user.role !== "admin"
  ) {
    redirect(
      "/unauthorised",
    )
  }

  await dbConnect()

  const account =
    await PromoterAccount.findOne({
      promoterId:
        user.id,
    }).lean()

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
          account.disabledReason,
        )
        ? "action_required"
        : hasPendingVerification
          ? "pending_verification"
          : ready
            ? "ready"
            : "incomplete"

  const payoutCountryCode =
    (
      account?.countryCode ??
      // Mexico only for now, the country can't be chosen:
      // process.env.STRIPE_CONNECT_DEFAULT_COUNTRY ??
      "MX"
    ).toUpperCase()

  const availablePayoutCurrencies =
    getPayableCurrencies(
      payoutCountryCode,
    )

  const initialPayoutCurrency =
    account?.defaultCurrency ??
    availablePayoutCurrencies[0] ??
    "MXN"

  const configuredCountry =
    (
      account?.countryCode ??
      // Mexico only for now, the country can't be chosen:
      // process.env.STRIPE_CONNECT_DEFAULT_COUNTRY ??
      "MX"
    ).toUpperCase()

  const initialCountry =
    getPayoutRoute(
      configuredCountry,
    )
      ? configuredCountry
      : "MX"

  const countryOptions =
    getPayoutCountryOptions()

  const back = await getTranslations("DashboardBack")

  return (
    <Page>
      <PageHeader back={{ href: "/dashboard", label: back("label") }} title={t("title")} />

      <Handoff>
        {(connect === "returned" || connect === "error" || connect === "missing") && (
          <div
            role={connect === "returned" ? "status" : "alert"}
            className={`mb-6 border-l-2 bg-surface p-4 ${
              connect === "returned" ? "border-lime" : connect === "error" ? "border-danger" : "border-warning"
            }`}
          >
            <p className="text-sm font-bold text-white">{t(`notices.${connect}.title`)}</p>
            <p className="mt-1 text-sm leading-6 text-muted">{t(`notices.${connect}.description`)}</p>
          </div>
        )}

        {connectionState === "ready" || connectionState === "pending_verification" ? (
          <div className="flex items-start gap-3 border-y border-line py-4">
            {connectionState === "ready"
              ? <BadgeCheck aria-hidden className="size-5 shrink-0 text-lime" />
              : <Clock3 aria-hidden className="size-5 shrink-0 text-warning" />}
            <div className="min-w-0">
              <h2 className={`text-sm font-semibold ${connectionState === "ready" ? "text-lime" : "text-warning"}`}>
                {t(`status.${connectionState}.title`)}
              </h2>
              <p className="mt-1 text-sm leading-6 text-muted">{t(`status.${connectionState}.description`)}</p>
            </div>
          </div>
        ) : (
          <ConnectPayoutAccount
            state={connectionState}
            initialCountry={initialCountry}
            countryOptions={countryOptions}
            initialCurrency={initialPayoutCurrency}
            currencyLocked={Boolean(account)}
          />
        )}

        <DetailsGroup className="mt-10">
          {/* When the money arrives, and what can delay it: open from the start. */}
          <DetailsRow defaultOpen title={t("holding.title")}>{t("holding.description")}</DetailsRow>
          <DetailsRow title={t("currency.title")}>
            <p>{t("currency.description", { currency: account?.defaultCurrency ?? "MXN" })}</p>
            {account && <p>{t("currencySelection.lockedDescription")}</p>}
          </DetailsRow>
        </DetailsGroup>
      </Handoff>
    </Page>
  )
}
