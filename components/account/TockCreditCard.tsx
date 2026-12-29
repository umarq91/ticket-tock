// components/account/TockCreditCard.tsx
//
// The customer's TockCredit on the dashboard and the account page: what the
// price-drop guarantee has paid them so far (lib/pricing/priceDropGuarantee.ts).
// Earned credit shows as a reward card with Tock; credit that unlocks after
// its event is the headline. With nothing earned yet, a small explainer;
// once it has all been spent, "All used" with the date it last went on a
// ticket.

import {
  getFormatter,
  getTranslations,
} from "next-intl/server"

import { LockKeyhole } from "lucide-react"

import { LogoBadge } from "@/components/events/TockCountdownBadge"
import { toMajorUnits } from "@/lib/pricing/currencyUnits"
import type { TockCreditBalance } from "@/lib/pricing/priceDropGuarantee"

export async function TockCreditCard({
  balances,
  lastUsedAt = null,
}: {
  balances: TockCreditBalance[]
  // When credit last went on a ticket (getLastTockCreditUse).
  lastUsedAt?: Date | null
}) {
  const [t, format] =
    await Promise.all([
      getTranslations("TockCredit"),
      getFormatter(),
    ])

  const money = (
    amount: number,
    currency: TockCreditBalance["currency"],
  ) =>
    format.number(
      toMajorUnits(amount, currency),
      {
        style: "currency",
        currencyDisplay: "code",
        currency,
        maximumFractionDigits:
          currency === "CLP" ? 0 : 2,
      },
    )

  const pending =
    balances.filter(
      (balance) => balance.pending > 0,
    )

  const ready =
    balances.filter(
      (balance) => balance.amount > 0,
    )

  const joined = (
    list: TockCreditBalance[],
    field: "amount" | "pending",
  ) =>
    list
      .map((balance) =>
        money(
          balance[field],
          balance.currency,
        ),
      )
      .join(" · ")

  // Nothing earned yet: a small card that explains the guarantee.
  if (
    pending.length === 0 &&
    ready.length === 0
  ) {
    return (
      <section className="mt-8 flex gap-4 border-t border-line p-5">
        <LogoBadge size={44} />

        <div className="min-w-0">
          <p className="text-xs font-black uppercase tracking-[0.14em] text-lime">
            TockCredit
          </p>

          <p className="mt-1 text-2xl font-black text-white">
            {lastUsedAt ? t("allUsed") : t("empty")}
          </p>

          {lastUsedAt && (
            <p className="mt-1 text-sm font-semibold leading-6 text-lime">
              {t("lastUsed", {
                date: format.dateTime(lastUsedAt, {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                  timeZone: "America/Mexico_City",
                }),
              })}
            </p>
          )}

          <p className="mt-2 text-sm leading-6 text-white/78">
            {t("explainer")}
          </p>
        </div>
      </section>
    )
  }

  // Credit still waiting for its event is the headline: it's the news.
  const waiting =
    pending.length > 0

  // The soonest date any ready credit must be used by (12 months after it
  // was earned).
  const useBy =
    ready
      .map((balance) => balance.useBy)
      .filter((value): value is string => !!value)
      .sort()[0] ?? null

  return (
    <section className="mt-8 border-y border-line">
      <div className="flex flex-wrap items-center gap-x-7 gap-y-4 py-6">
        <div className="min-w-0 flex-[1_1_300px]">
          <div className="flex items-center gap-2.5">
            <LogoBadge size={24} />
            <p className="text-xs font-black uppercase tracking-[0.16em] text-lime">
              {t("eyebrow")}
            </p>
          </div>

          <p className="mt-2 text-3xl font-black leading-tight tracking-[-0.03em] text-white sm:text-4xl">
            {waiting
              ? joined(pending, "pending")
              : joined(ready, "amount")}{" "}
            <span className="text-lime">
              {waiting
                ? t("onItsWay")
                : t("readyToSpend")}
            </span>
          </p>

          <p className="mt-2 max-w-xl text-sm leading-6 text-white/82 sm:text-[15px]">
            {t("dropped")}
          </p>
        </div>

        <div className="flex min-w-0 flex-[0_1_260px] flex-col gap-2.5">
          {waiting && (
            <div className="flex items-center gap-3 rounded-md border border-lime/35 bg-lime/10 px-3.5 py-3">
              <LockKeyhole aria-hidden="true" className="h-5 w-5 shrink-0 text-lime" />
              <div className="min-w-0">
                <p className="text-sm font-black text-lime">
                  {t("unlocksTitle")}
                </p>
                <p className="text-[13px] text-white/78">
                  {t("readyNow", {
                    amount:
                      ready.length > 0
                        ? joined(ready, "amount")
                        : money(0, pending[0].currency),
                  })}
                </p>
              </div>
            </div>
          )}

          {useBy ? (
            <>
              <p className="text-[13px] leading-5 text-white/70">
                {t("useAnywhere")}
              </p>

              <span className="self-start rounded-md border border-lime/40 bg-lime/10 px-3 py-1 text-xs font-black text-lime">
                {t("useBy", {
                  date:
                    format.dateTime(
                      new Date(useBy),
                      {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                        timeZone: "UTC",
                      },
                    ),
                })}
              </span>
            </>
          ) : (
            <p className="text-[13px] leading-5 text-white/70">
              {t("afterUnlock")}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
