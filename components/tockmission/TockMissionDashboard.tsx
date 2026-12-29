// components/tockmission/TockMissionDashboard.tsx

"use client"

import {
  BadgeDollarSign,
  Check,
  Camera,
  Clock3,
  Copy,
  MessageCircle,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState } from "react"

import type { TockMissionSummary } from "@/lib/referrals/tockmissionData"
import { Expandable, ProgressButton, ShowMore } from "@/components/motion"
import { PageHeader, SectionTitle } from "@/components/ui/Page"

function formatUsd(cents: number, locale: string) {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "USD" }).format(cents / 100)
}

function formatDate(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(value))
}

export function TockMissionDashboard({
  summary,
  locale,
  connectState,
}: {
  summary: TockMissionSummary
  locale: string
  connectState: string | null
}) {
  const t = useTranslations("TockMission")
  const ui = useTranslations("UiAccount.tockmission")
  const router = useRouter()
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState<"withdraw" | "connect" | null>(null)
  const [message, setMessage] = useState<string | null>(
    connectState === "returned" ? t("connect.returned") : connectState === "refresh" ? t("connect.expired") : null,
  )
  // Mexico only for now: country picker hidden.
  // const [country, setCountry] = useState(
  //   summary.payoutAccount.countryCode ?? summary.payoutCountries[0] ?? "",
  // )
  const country = summary.payoutAccount.countryCode ?? "MX"

  const shareText = t("share.message", { link: summary.shareUrl })

  function errorMessage(code: string | undefined, detail?: string) {
    const key = `errors.${code ?? "generic"}`
    const text = t.has(key) ? t(key) : t("errors.generic")
    return detail ? `${text} (${detail})` : text
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(summary.shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setMessage(summary.shareUrl)
    }
  }

  async function shareInstagram() {
    // Instagram has no way to pre-fill a post from the web: copy the link,
    // then open Instagram so it can be pasted in a story or bio.
    await copyLink()
    window.open("https://www.instagram.com/", "_blank", "noopener,noreferrer")
  }

  async function startOnboarding() {
    setBusy("connect")
    setMessage(null)

    try {
      const response = await fetch("/api/tockmission/connect/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ countryCode: summary.payoutAccount.exists ? null : country }),
      })
      const data = (await response.json()) as { ok: boolean; url?: string; error?: { code: string; detail?: string } }

      if (data.ok && data.url) {
        window.location.assign(data.url)
        return
      }

      setMessage(errorMessage(data.error?.code, data.error?.detail))
    } catch {
      setMessage(t("errors.generic"))
    }

    setBusy(null)
  }

  async function withdraw() {
    setBusy("withdraw")
    setMessage(null)

    try {
      const response = await fetch("/api/tockmission/withdraw", { method: "POST" })
      const data = (await response.json()) as {
        ok: boolean
        data?: { amount: number; status?: string }
        error?: { code: string; detail?: string }
      }

      if (data.ok && data.data) {
        setMessage(
          t("withdraw.success", {
            amount: formatUsd(data.data.amount, locale),
          }),
        )
        router.refresh()
      } else {
        setMessage(errorMessage(data.error?.code, data.error?.detail))
      }
    } catch {
      setMessage(t("errors.generic"))
    }

    setBusy(null)
  }

  const { balance } = summary
  const belowMinimum = balance.withdrawable < summary.minimumWithdrawal
  const minimumProgress = summary.minimumWithdrawal > 0
    ? Math.round(Math.min(1, balance.withdrawable / summary.minimumWithdrawal) * 100)
    : 100

  return (
    <div className="space-y-8">
      <div>
        <PageHeader title={t("title")} description={t("netRevenueShort")} />
        <a href="/terms#tockmission" className="inline-flex min-h-11 items-center text-sm font-semibold text-lime underline">
          {t("seeTerms")}
        </a>
      </div>

      <section className="border-y border-line py-5">
        <SectionTitle>{t("code.title")}</SectionTitle>
        <div className="flex flex-wrap items-center gap-3">
          <span className="tt-mono rounded-md border border-line bg-surface px-4 py-3 text-2xl font-bold text-white">
            {summary.code}
          </span>
          <span className="break-all text-sm text-muted">{summary.shareUrl}</span>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" onClick={copyLink} aria-live="polite" className="tt-primary">
            {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
            {copied ? t("share.copied") : t("share.copy")}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="tt-secondary"
          >
            <MessageCircle aria-hidden className="size-4" /> WhatsApp
          </a>
          <button type="button" onClick={shareInstagram} className="tt-secondary">
            <Camera aria-hidden className="size-4" /> Instagram
          </button>
        </div>
        {summary.isPromoter && (
          <p className="mt-4 text-sm text-muted">
            {summary.lifetimeZeroCommission ? t("promoterPerk.earned") : t("promoterPerk.pitch")}
          </p>
        )}
      </section>

      {(summary.referredCount > 0 || balance.pending > 0 || balance.withdrawable > 0 || balance.paid > 0) && <section className="grid grid-cols-2 gap-px overflow-hidden rounded-[12px] border border-line bg-line sm:grid-cols-4">
        <Stat icon={Users} label={t("stats.referred")} value={String(summary.referredCount)} />
        <Stat icon={Clock3} label={t("stats.pending")} value={formatUsd(balance.pending, locale)} hint={t("stats.pendingHint")} />
        <Stat icon={Wallet} label={t("stats.available")} value={formatUsd(balance.withdrawable, locale)} />
        <Stat icon={BadgeDollarSign} label={t("stats.paid")} value={formatUsd(balance.paid, locale)} />
      </section>}

      {(balance.onHold > 0 || balance.owed > 0) && (
        <p className="text-xs text-white/65">
          {balance.onHold > 0 && t("stats.onHold", { amount: formatUsd(balance.onHold, locale) })}{" "}
          {balance.owed > 0 && t("stats.owed", { amount: formatUsd(balance.owed, locale) })}
        </p>
      )}

      <section className="border-t border-line pt-6">
        <h2 className="tt-display flex items-center gap-2 text-2xl text-white">
          <Wallet aria-hidden className="h-5 w-5 text-lime" />
          {t("withdraw.title")}
        </h2>
        {summary.minimumWithdrawal > 0 && (
          <div className="mt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-white/70">
              <span>{ui("towardMinimum")}</span>
              <span className="tt-mono text-white">
                {formatUsd(Math.min(balance.withdrawable, summary.minimumWithdrawal), locale)} / {formatUsd(summary.minimumWithdrawal, locale)}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={ui("towardMinimum")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={minimumProgress}
              className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"
            >
              <div
                className="h-full origin-left rounded-full bg-[#c7ff1a] motion-safe:transition-transform motion-safe:duration-700"
                style={{ transform: `scaleX(${minimumProgress / 100})` }}
              />
            </div>
          </div>
        )}

        {!summary.payoutAccount.ready ? (
          <div className="mt-4 space-y-4">
            <p className="flex items-start gap-2 text-sm text-white/80">
              <ShieldCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-lime" />
              {summary.payoutAccount.exists ? t("connect.finish") : t("connect.intro")}
            </p>
            {/* Mexico only for now: country picker hidden.
            {!summary.payoutAccount.exists && (
              <label className="block text-sm text-white">
                {t("connect.country")}
                <select
                  value={country}
                  onChange={(event) => setCountry(event.target.value)}
                  className="mt-2 block w-full max-w-xs rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white"
                >
                  {summary.payoutCountries.map((code) => (
                    <option key={code} value={code}>
                      {new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code}
                    </option>
                  ))}
                </select>
              </label>
            )} */}
            <ProgressButton
              type="button"
              variant="primary"
              onClick={startOnboarding}
              state={busy === "connect" ? "loading" : "idle"}
              disabled={busy !== null || (!summary.payoutAccount.exists && !country)}
            >
              <ShieldCheck aria-hidden className="h-4 w-4" />
              {summary.payoutAccount.exists ? t("connect.continue") : t("connect.start")}
            </ProgressButton>
          </div>
        ) : (
          <p className="mt-3 text-sm text-white/80">
            {summary.payoutAccount.sharedWithPromoterPayouts ? t("connect.readyShared") : t("connect.ready")}
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-4">
          <ProgressButton
            type="button"
            onClick={withdraw}
            state={busy === "withdraw" ? "loading" : "idle"}
            variant={summary.canWithdraw ? "primary" : "secondary"}
            disabled={!summary.canWithdraw || busy !== null}
            className="disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Wallet aria-hidden className="h-4 w-4" />
            {t("withdraw.button", { amount: formatUsd(balance.withdrawable, locale) })}
          </ProgressButton>
          {belowMinimum && (
            <span className="text-xs text-white/65">
              {t("withdraw.minimum", { amount: formatUsd(summary.minimumWithdrawal, locale) })}
            </span>
          )}
        </div>

        {/* Messages show here, next to the buttons that cause them. */}
        {message && (
          <p role="status" className="tt-handoff mt-5 rounded-md border border-line bg-surface px-4 py-3 text-sm font-semibold text-white">
            {message}
          </p>
        )}
      </section>

      <section className="border-t border-line pt-6">
        <h2 className="text-xl font-black text-white">{t("history.title")}</h2>
        {summary.history.length === 0 ? (
          <p className="mt-3 text-sm text-white/65">{t("history.empty")}</p>
        ) : (
          <div className="mt-4">
            <ShowMore as="ul" limit={5} className="divide-y divide-white/5">
              {summary.history.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-white">
                      {item.eventTitle ?? t("history.ticketOrder")}
                    </p>
                    <p className="text-xs text-white/65">
                      {t(`history.source.${item.source}`)} · {formatDate(item.createdAt, locale)}
                      {item.status === "pending" &&
                        ` · ${t("history.availableFrom", { date: formatDate(item.availableAt, locale) })}`}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 text-right">
                    <p className={item.status === "reversed" ? "tt-mono text-white/50 line-through" : "tt-mono font-semibold text-white"}>
                      {formatUsd(item.amount, locale)}
                    </p>
                    <span
                      className="tt-chip"
                      data-tone={item.onHold || item.status === "pending" ? "warning" : item.status === "reversed" ? "danger" : "lime"}
                    >
                      {item.onHold ? t("history.status.on_hold") : t(`history.status.${item.status}`)}
                      {item.reversedAmount > 0 && item.status !== "reversed" &&
                        ` · −${formatUsd(item.reversedAmount, locale)}`}
                    </span>
                  </div>
                </li>
              ))}
            </ShowMore>
          </div>
        )}
      </section>

      <section className="border-t border-line pt-6">
        <h2 className="tt-display text-2xl text-white">{t("faq.title")}</h2>
        <div className="mt-4 divide-y divide-white/10 border-y border-white/10">
          <Expandable
            summaryClassName="min-h-12"
            summary={<span className="text-base font-semibold text-white">{t("faq.withdrawWhen.q")}</span>}
          >
            <p className="pb-4 text-sm leading-6 text-white/85">{t("faq.withdrawWhen.a")}</p>
          </Expandable>
          <Expandable
            summaryClassName="min-h-12"
            summary={<span className="text-base font-semibold text-white">{t("netRevenueTitle")}</span>}
          >
            <p className="pb-4 text-sm leading-6 text-muted">{t("netRevenueDefinition")}</p>
            <a href="/terms#tockmission" className="mb-3 inline-flex min-h-11 items-center text-sm font-semibold text-lime underline">{t("seeTerms")}</a>
          </Expandable>
          <Expandable
            summaryClassName="min-h-12"
            summary={<span className="text-base font-semibold text-white">{ui("pendingQ")}</span>}
          >
            <p className="pb-4 text-sm leading-6 text-white/85">{t("stats.pendingHint")}</p>
          </Expandable>
        </div>
      </section>
    </div>
  )
}

function Stat({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Users
  label: string
  value: string
  hint?: string
}) {
  return (
    <div className="min-w-0 bg-surface p-4">
      <p className="flex items-center gap-2 text-xs font-semibold text-muted">
        <Icon aria-hidden className="size-4 shrink-0 text-lime" />
        {label}
      </p>
      <p className="tt-stat-value mt-2 break-words text-2xl text-white">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  )
}
