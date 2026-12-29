import {
  getFormatter,
  getTranslations,
} from "next-intl/server"
import { SectionTitle, Stats } from "@/components/ui/Page"
import { FinancialActions } from "./FinancialActions"

export interface CurrencyFinancialSummary {
  currency: string

  grossSales: number
  platformCommission: number
  processingFees: number

  netEarnings: number

  pendingBalance: number
  availableBalance: number
  settlementBalance: number

  transferredTotal: number

  refundTotal: number
  disputeTotal: number

  recoveryBalance: number
}

interface FinancialSummaryProps {
  summaries:
  CurrencyFinancialSummary[]

  // Early payout requests waiting for review, keyed by currency.
  openEarlyPayouts?: Record<
    string,
    {
      amount: number
      requestedAt: string
    }
  >

  currentCommissionRateBps:
  number
}

const ZERO_DECIMAL_CURRENCIES =
  new Set([
    "CLP",
    "JPY",
    "KRW",
  ])

function toMajorUnits(
  amount: number,
  currency: string,
) {
  return ZERO_DECIMAL_CURRENCIES.has(
    currency.toUpperCase(),
  )
    ? amount
    : amount / 100
}

export async function FinancialSummary({
  summaries,
  currentCommissionRateBps,
  openEarlyPayouts,
}: FinancialSummaryProps) {
  const [
    t,
    format,
  ] = await Promise.all([
    getTranslations(
      "FinancialDashboard",
    ),

    getFormatter(),
  ])

  function formatMoney(
    amount: number,
    currency: string,
  ) {
    return format.number(
      toMajorUnits(
        amount,
        currency,
      ),
      {
        style:
          "currency",
        currencyDisplay:
          "code",

        currency,

        maximumFractionDigits:
          currency === "CLP"
            ? 0
            : 2,
      },
    )
  }

  const commissionRate = format.number(currentCommissionRateBps / 10000, {
    style: "percent",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })

  return (
    <div className="space-y-12">
      {summaries.map((summary) => {
        const { currency, recoveryBalance } = summary
        const money = (amount: number) => formatMoney(amount, currency)
        // A normal space, so a long amount wraps after the currency on phones.
        const stat = (amount: number) =>
          <span className="text-lg sm:text-2xl">{money(amount).replace(/\u00a0/g, " ")}</span>
        const available = Math.max(0, summary.availableBalance)
        const actions = (
          <FinancialActions
            currency={currency}
            openEarlyPayout={openEarlyPayouts?.[currency] ?? null}
            recoveryBalance={recoveryBalance}
            earlyPayoutMaximum={Math.max(0, summary.pendingBalance - recoveryBalance)}
          />
        )
        const breakdown: [label: string, value: string, tone?: string][] = [
          [t("cards.grossSales"), money(summary.grossSales)],
          [t("cards.commissionPaid"), money(summary.platformCommission)],
          [t("cards.currentCommissionRate"), commissionRate],
          [t("cards.processingFees"), money(summary.processingFees)],
          [t("cards.refunds"), money(summary.refundTotal), summary.refundTotal > 0 ? "text-danger" : undefined],
          [t("cards.disputes"), money(summary.disputeTotal), summary.disputeTotal > 0 ? "text-danger" : undefined],
        ]

        return (
          <section key={currency} aria-label={t("currencySummary", { currency })} className="space-y-4">
            {summaries.length > 1 && <SectionTitle>{t("currencySummary", { currency })}</SectionTitle>}

            {/* Money owed comes before everything else. */}
            {recoveryBalance > 0 && actions}

            <Stats items={[
              { label: t("cards.available"), value: stat(available), tone: available > 0 ? "lime" : undefined },
              { label: t("cards.held"), value: stat(summary.pendingBalance) },
              { label: t("cards.processing"), value: stat(summary.settlementBalance) },
              { label: t("cards.transferred"), value: stat(summary.transferredTotal) },
            ]} />

            {recoveryBalance <= 0 && actions}

            <dl className="tt-card px-5 py-2 text-sm">
              {breakdown.map(([label, value, tone]) => (
                <div key={label} className="flex items-baseline justify-between gap-4 border-b border-line py-3">
                  <dt className="min-w-0 text-muted">{label}</dt>
                  <dd className={`shrink-0 font-semibold tabular-nums ${tone ?? "text-white"}`}>{value}</dd>
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-4 py-4 text-base font-bold text-white">
                <dt className="min-w-0">{t("cards.netEarnings")}</dt>
                <dd className="shrink-0 tabular-nums">{money(summary.netEarnings)}</dd>
              </div>
            </dl>
          </section>
        )
      })}
    </div>
  )
}
