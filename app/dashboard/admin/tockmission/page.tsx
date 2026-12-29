// app/dashboard/admin/tockmission/page.tsx
//
// Admin: TockMission referrers, their earnings and payouts, and the most
// recent earnings with hold / reverse controls.

import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import { getLocale, getTranslations } from "next-intl/server"

import { TockMissionEarningControls } from "@/components/admin/TockMissionEarningControls"
import { Expandable } from "@/components/motion"
import { EmptyState, Page, PageHeader, SectionTitle, Stats } from "@/components/ui/Page"
import { requireCurrentUser } from "@/lib/auth/requireCurrentUser"
import { TOCKMISSION_ENABLED } from "@/lib/features"
import { getTockMissionAdminData } from "@/lib/referrals/tockmissionData"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminTockMission")

  return {
    title: t("metadata.title"),
    robots: { index: false, follow: false },
  }
}

export default async function AdminTockMissionPage() {
  if (!TOCKMISSION_ENABLED) {
    notFound()
  }

  const user = await requireCurrentUser()

  if (user.role !== "admin") {
    redirect("/unauthorised")
  }

  const [t, ui, back, locale, data] = await Promise.all([
    getTranslations("AdminTockMission"),
    getTranslations("UiDashboard.tockmission"),
    getTranslations("DashboardBack"),
    getLocale(),
    getTockMissionAdminData(),
  ])

  const usd = (cents: number) =>
    new Intl.NumberFormat(locale, { style: "currency", currency: "USD" }).format(cents / 100)
  const date = (value: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(value))

  const totals = data.referrers.reduce(
    (sum, referrer) => ({
      earned: sum.earned + referrer.earned,
      reversed: sum.reversed + referrer.reversed,
      paid: sum.paid + referrer.paid,
    }),
    { earned: 0, reversed: 0, paid: 0 },
  )
  const heldEarnings = data.earnings.filter((earning) => earning.heldByAdmin).length
  const statusTone: Record<string, string | undefined> = { pending: "warning", available: "lime", paid: undefined, reversed: "danger" }

  return (
    <Page width="wide">
        <PageHeader
          back={{ href: "/dashboard", label: back("label") }}
          title={t("title")}
          description={t("description")}
        />

        {data.referrers.length > 0 && (
          <>
            <Stats items={[
              { label: ui("referrers"), value: data.referrers.length },
              { label: t("referrers.earned"), value: usd(totals.earned) },
              { label: t("referrers.paid"), value: usd(totals.paid) },
              { label: t("referrers.reversed"), value: usd(totals.reversed), tone: totals.reversed > 0 ? "danger" : undefined },
            ]} />
            <p className="mt-2 text-sm text-muted">{ui("totalsNote", { held: heldEarnings })}</p>
          </>
        )}

        <section className="mt-12">
          <SectionTitle>{t("referrers.title")}</SectionTitle>
          {data.referrers.length === 0 ? (
            <EmptyState title={t("referrers.empty")} />
          ) : (
            <div role="region" aria-label={t("referrers.title")} tabIndex={0} className="overflow-x-auto border-y border-line [&_thead]:bg-surface">
            <table className="w-full min-w-[56rem] text-left text-sm text-white/90">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="px-5 py-2">{t("referrers.name")}</th>
                  <th className="px-3 py-2">{t("referrers.code")}</th>
                  <th className="px-3 py-2">{t("referrers.referred")}</th>
                  <th className="px-3 py-2">{t("referrers.earned")}</th>
                  <th className="px-3 py-2">{t("referrers.reversed")}</th>
                  <th className="px-3 py-2">{t("referrers.paid")}</th>
                  <th className="px-3 py-2">{t("referrers.payouts")}</th>
                  <th className="px-3 py-2">{t("referrers.held")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.referrers.map((referrer) => (
                  <tr key={referrer.id}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-white">{referrer.name}</p>
                      <p className="text-xs text-muted">
                        {referrer.email} · {referrer.role}
                        {referrer.lifetimeZeroCommission && ` · ${t("referrers.zeroForLife")}`}
                      </p>
                    </td>
                    <td className="px-3 py-3 tt-mono">{referrer.code ?? "—"}</td>
                    <td className="px-3 py-3">{referrer.referred}</td>
                    <td className="tt-mono px-3 py-3 tabular-nums text-lime">{usd(referrer.earned)}</td>
                    <td className="tt-mono px-3 py-3 tabular-nums">{usd(referrer.reversed)}</td>
                    <td className="tt-mono px-3 py-3 tabular-nums">{usd(referrer.paid)}</td>
                    <td className="px-3 py-3">{referrer.payouts}</td>
                    <td className="px-3 py-3">{referrer.held}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </section>

        <section className="mt-12">
          <SectionTitle>{t("earnings.title")}</SectionTitle>
          {data.earnings.length === 0 ? (
            <EmptyState title={t("earnings.empty")} />
          ) : (
            <div role="region" aria-label={t("earnings.title")} tabIndex={0} className="overflow-x-auto border-y border-line [&_thead]:bg-surface">
            <table className="w-full min-w-[64rem] text-left text-sm text-white/90">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="px-5 py-2">{t("earnings.referrer")}</th>
                  <th className="px-3 py-2">{t("earnings.order")}</th>
                  <th className="px-3 py-2">{t("earnings.breakdown")}</th>
                  <th className="px-3 py-2">{t("earnings.amount")}</th>
                  <th className="px-3 py-2">{t("earnings.status")}</th>
                  <th className="px-3 py-2">{t("earnings.actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.earnings.map((earning) => (
                  <tr key={earning.id} className="align-top">
                    <td className="px-5 py-3">
                      <p className="text-white">{earning.referrerName}</p>
                      <p className="text-xs text-muted">{t(`source.${earning.source}`)} · {date(earning.createdAt)}</p>
                    </td>
                    <td className="px-3 py-3 tt-mono text-xs">{earning.orderId}</td>
                    <td className="px-3 py-3 text-xs text-white/80">
                      <Expandable summaryClassName="!py-1 text-xs font-semibold text-white/85" summary={ui("showBreakdown")}>
                      <p className="max-w-sm pb-1 leading-5">
                      {t("earnings.breakdownLine", {
                        gross: `${earning.breakdown.gross} ${earning.breakdown.orderCurrency}`,
                        fee: `${earning.breakdown.serviceFee} ${earning.breakdown.orderCurrency}`,
                        feeUsd: usd(earning.breakdown.serviceFeeSettlement),
                        processing: usd(earning.breakdown.processingFeeDeducted),
                        tax: usd(earning.breakdown.tax),
                        partner: usd(earning.breakdown.partnerShare),
                        base: usd(earning.breakdown.base),
                        rate: earning.breakdown.rateBps / 100,
                      })}
                      </p>
                      </Expandable>
                    </td>
                    <td className="tt-mono px-3 py-3 font-semibold tabular-nums">
                      {usd(earning.amount)}
                      {earning.reversedAmount > 0 && (
                        <p className="text-xs text-danger">−{usd(earning.reversedAmount)}</p>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span className="tt-chip" data-tone={statusTone[earning.status]}><span aria-hidden className="tt-dot" />{t(`status.${earning.status}`)}</span>
                      {earning.heldByAdmin && <span className="tt-chip mt-1" data-tone="warning">{t("status.on_hold")}</span>}
                      {earning.status === "pending" && (
                        <p className="text-xs text-muted">{t("earnings.availableFrom", { date: date(earning.availableAt) })}</p>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <TockMissionEarningControls
                        earningId={earning.id}
                        heldByAdmin={earning.heldByAdmin}
                        manuallyReversed={earning.manuallyReversed}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </section>
    </Page>
  )
}
