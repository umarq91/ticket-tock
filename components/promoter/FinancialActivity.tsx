import { ShowMore } from "@/components/motion"
import { SectionTitle } from "@/components/ui/Page"
import {
  getFormatter,
  getTranslations,
} from "next-intl/server"

export interface FinancialActivityItem {
  id: string

  type: string
  descriptionCode: string

  amount: number
  currency: string
  status: string

  createdAt: string

  commissionRateBps?:
  | number
  | null
}

export interface SettlementActivityItem {
  id: string
  settlementNumber: string

  currency: string
  transferAmount: number
  status: string

  eligibleAt: string
  transferredAt:
  | string
  | null
}

interface FinancialActivityProps {
  entries:
  FinancialActivityItem[]

  settlements:
  SettlementActivityItem[]
}

const FINISHED = new Set(["transferred", "partially_reversed", "reversed", "cancelled"])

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

export async function FinancialActivity({
  entries,
  settlements,
}: FinancialActivityProps) {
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

  // Payouts still on their way come first.
  const payouts = [...settlements].sort((a, b) =>
    Number(FINISHED.has(a.status)) - Number(FINISHED.has(b.status)))

  return (
    <div className="mt-12 grid gap-12 lg:grid-cols-2">
      <section>
        <SectionTitle>{t("settlements.title")}</SectionTitle>
        {payouts.length === 0 ? (
          <p className="text-sm text-muted">{t("settlements.empty")}</p>
        ) : (
          <ShowMore limit={8} className="divide-y divide-line border-y border-line">
            {payouts.map((settlement) => {
              const statusKey = `settlementStatuses.${settlement.status}`
              return (
                <div key={settlement.id} className="flex items-start justify-between gap-4 py-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">
                      {settlement.transferredAt
                        ? t("settlements.transferredAt", {
                          date: format.dateTime(new Date(settlement.transferredAt), { dateStyle: "medium" }),
                        })
                        : t("settlements.eligibleAt", {
                          date: format.dateTime(new Date(settlement.eligibleAt), { dateStyle: "medium" }),
                        })}
                    </p>
                    <p className="tt-mono mt-1 break-all text-xs text-muted">{settlement.settlementNumber}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-2">
                    <p className="text-sm font-bold tabular-nums text-white">
                      {formatMoney(settlement.transferAmount, settlement.currency)}
                    </p>
                    <span className="tt-chip" data-tone={
                      settlement.status === "transferred" ? "lime"
                        : settlement.status === "failed" ? "danger"
                          : FINISHED.has(settlement.status) ? undefined : "warning"
                    }>
                      <span aria-hidden className="tt-dot" />
                      {t.has(statusKey) ? t(statusKey) : settlement.status}
                    </span>
                  </div>
                </div>
              )
            })}
          </ShowMore>
        )}
      </section>

      <section>
        <SectionTitle>{t("activity.title")}</SectionTitle>
        {entries.length === 0 ? (
          <p className="text-sm text-muted">{t("activity.empty")}</p>
        ) : (
          <ShowMore limit={8} className="divide-y divide-line border-y border-line">
            {entries.map((entry) => {
              const positive = entry.amount >= 0
              const descriptionKey = `descriptions.${entry.descriptionCode}`
              const statusKey = `statuses.${entry.status}`
              const commissionRate = typeof entry.commissionRateBps === "number"
                ? format.number(entry.commissionRateBps / 10000, {
                  style: "percent",
                  minimumFractionDigits: 0,
                  maximumFractionDigits: 2,
                })
                : null

              return (
                <div key={entry.id} className="flex items-start justify-between gap-4 py-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">
                      {t.has(descriptionKey) ? t(descriptionKey) : entry.descriptionCode}
                    </p>
                    <p className="mt-1 text-xs leading-5 text-muted">
                      {format.dateTime(new Date(entry.createdAt), { dateStyle: "medium", timeStyle: "short" })}
                      {" · "}
                      {t.has(statusKey) ? t(statusKey) : entry.status}
                      {commissionRate && ` · ${commissionRate}`}
                    </p>
                  </div>
                  <p className={`shrink-0 text-sm font-bold tabular-nums ${positive ? "text-lime" : "text-white"}`}>
                    {positive ? "+" : ""}{formatMoney(entry.amount, entry.currency)}
                  </p>
                </div>
              )
            })}
          </ShowMore>
        )}
      </section>
    </div>
  )
}
