"use client"

// The price-drop countdown at the top of the event page (Cantina build list
// item 1): large, next to the current price, so buyers see it before
// scrolling. When no further price change is coming it counts down to the
// end of ticket sales instead (item 2). Tapping it jumps to the tickets.

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { PICK_TICKET_TIER_EVENT } from "./pickTicketTier"
import {
  useFormatter,
  useTranslations,
} from "next-intl"

import {
  useCurrentTime,
} from "@/lib/client/useCurrentTime"
import {
  countdownProgress,
} from "@/lib/events/countdownDisplay"

import { ArrowDownToLine } from "lucide-react"

import {
  LogoBadge,
  TockCountdownBadge,
} from "./TockCountdownBadge"
import { useCountdownText } from "./useCountdownText"

export interface HeroCountdownTier {
  id?: string
  name?: string
  currentPrice: number
  currency: string
  salesStatus: string
  nextPriceDropAt?: string | null
  // When the current wait began (the last drop, or the schedule's start),
  // so Tock's ring can show how far along it is.
  lastPriceChangeAt?: string | null
  stageMode?: boolean
  // For the "buy now" lines under the countdown.
  remainingQuantity?: number | null
  // "Only when few left": true once few remain (the count stays hidden).
  fewLeft?: boolean
  totalQuantity?: number
  soldQuantity?: number
  floorPrice?: number
  dropsLeft?: number | null
  lowestPrice?: number | null
  soldSinceLastDrop?: number | null
}

export function HeroPriceCountdown({
  tiers,
  salesCloseAt,
  guarantee = false,
}: {
  tiers: HeroCountdownTier[]
  salesCloseAt: string | null
  // The price-drop guarantee is on (lib/features.ts).
  guarantee?: boolean
}) {
  const t =
    useTranslations(
      "EventDetails.heroCountdown",
    )

  const format =
    useFormatter()

  const now =
    useCurrentTime()

  const countdownText =
    useCountdownText()

  const router =
    useRouter()

  // While a price drop is due but not applied yet ("Dropping now…"),
  // reload the page data quietly every 15 seconds so the new price shows.
  useEffect(() => {
    const interval =
      setInterval(() => {
        const dropDue =
          tiers.some(
            (tier) =>
              !tier.stageMode &&
              Boolean(tier.nextPriceDropAt) &&
              new Date(
                tier.nextPriceDropAt as string,
              ).getTime() <= Date.now() &&
              (tier.dropsLeft ?? 0) > 0,
          )

        if (dropDue) {
          router.refresh()
        }
      }, 15_000)

    return () =>
      clearInterval(interval)
  }, [tiers, router])

  const onSale =
    tiers.filter(
      (tier) =>
        tier.salesStatus ===
        "on_sale",
    )

  if (
    onSale.length === 0 ||
    now === null
  ) {
    return null
  }

  // More than one ticket type on sale: list them all under the countdown.
  const several =
    onSale.length > 1

  // The tier whose price drops next; ties go to the cheaper one.
  const dropping =
    onSale
      .filter(
        (tier) =>
          !tier.stageMode &&
          tier.nextPriceDropAt &&
          new Date(
            tier.nextPriceDropAt,
          ).getTime() > now,
      )
      .sort(
        (first, second) =>
          new Date(
            first.nextPriceDropAt ?? 0,
          ).getTime() -
          new Date(
            second.nextPriceDropAt ?? 0,
          ).getTime() ||
          first.currentPrice -
          second.currentPrice,
      )[0]

  const cheapest =
    [...onSale].sort(
      (first, second) =>
        first.currentPrice -
        second.currentPrice,
    )[0]

  const shown =
    dropping ??
    cheapest

  const target =
    dropping?.nextPriceDropAt
      ? new Date(
        dropping.nextPriceDropAt,
      ).getTime()
      : salesCloseAt
        ? new Date(
          salesCloseAt,
        ).getTime()
        : null

  if (
    target === null ||
    target <= now
  ) {
    return null
  }

  const price =
    format.number(
      shown.currentPrice,
      {
        style: "currency",
        currencyDisplay: "code",
        currency: shown.currency,
        maximumFractionDigits:
          shown.currency === "CLP"
            ? 0
            : 2,
      },
    )

  const countdown =
    countdownText(
      target,
      now,
      dropping
        ? "drop"
        : "salesClose",
    )

  const progress =
    dropping
      ? countdownProgress(
        dropping.lastPriceChangeAt
          ? new Date(
            dropping.lastPriceChangeAt,
          ).getTime()
          : null,
        target,
        now,
      )
      : null

  const live =
    countdown.stage === "live"

  const formatMoney =
    (amount: number) =>
      format.number(
        amount,
        {
          style: "currency",
          currencyDisplay: "code",
          currency: shown.currency,
          maximumFractionDigits:
            shown.currency === "CLP"
              ? 0
              : 2,
        },
      )

  return (
    <div className="mt-6 max-w-xl">
    <a
      href="#tickets"
      className={`flex items-center gap-4 rounded-3xl border px-4 py-3.5 transition hover:-translate-y-0.5 sm:gap-5 sm:px-5 ${
        live
          ? "border-[#c7ff1a] bg-[#111316] shadow-[0_0_34px_rgba(199,255,26,0.22)]"
          : dropping
            ? "border-[#ff65d8]/45 bg-[#111316]"
            : "border-[#45dfff]/45 bg-[#111316]"
      }`}
    >
      <TockCountdownBadge
        progress={progress}
        stage={countdown.stage}
        tone={
          dropping
            ? "drop"
            : "salesClose"
        }
        size={96}
      />

      <span className="min-w-0 flex-1">
        <span className="block text-xs font-black uppercase tracking-wide text-white/80">
          {countdown.label}
        </span>

        <span
          className={`block font-black tabular-nums tracking-[-0.03em] ${
            live
              ? "text-3xl text-[#c7ff1a] sm:text-4xl"
              : countdown.stage === "date"
                ? "text-xl text-white sm:text-2xl"
                : "text-2xl text-white sm:text-3xl"
          }`}
          aria-live="off"
        >
          {countdown.time}
        </span>

        {several ? (
          dropping?.name && (
            <span className="mt-1.5 line-clamp-2 block text-sm font-extrabold text-white/82">
              {t("forTier", {
                name: dropping.name,
              })}
            </span>
          )
        ) : (
          <>
            <span className="mt-2 block text-xs font-black uppercase tracking-wide text-white/80">
              {dropping
                ? t("nowPrice")
                : t("fromPrice")}
            </span>

            <span className="block text-lg font-black text-[#c7ff1a] sm:text-xl">
              {price}
            </span>
          </>
        )}
      </span>
    </a>

    {several ? (
      <TierRows
        tiers={onSale}
        now={now}
        guarantee={guarantee}
      />
    ) : dropping && (
      <BuyNowLines
        tier={dropping}
        guarantee={guarantee}
        formatMoney={formatMoney}
      />
    )}
    </div>
  )
}

// Every ticket type on sale, when there is more than one: its price, when
// it drops next (or that it is final), how low it can go and whether few
// are left. Tidy rows; the big card above counts down to the soonest drop.
function TierRows({
  tiers,
  now,
  guarantee,
}: {
  tiers: HeroCountdownTier[]
  now: number
  guarantee: boolean
}) {
  const t =
    useTranslations(
      "PriceCountdown",
    )

  const format =
    useFormatter()

  const countdownText =
    useCountdownText()

  const money =
    (tier: HeroCountdownTier, amount: number) =>
      format.number(
        amount,
        {
          style: "currency",
          currencyDisplay: "code",
          currency: tier.currency,
          maximumFractionDigits:
            tier.currency === "CLP"
              ? 0
              : 2,
        },
      )

  // Cheapest first, the order buyers scan in.
  const sorted =
    [...tiers].sort(
      (first, second) =>
        first.currentPrice -
        second.currentPrice,
    )

  return (
    <div className="mt-3 flex flex-col gap-3">
      <ul className="divide-y divide-white/8 rounded-3xl border border-white/10 bg-[#111316] px-4">
        {sorted.map((tier, index) => {
          const nextDrop =
            !tier.stageMode &&
            tier.nextPriceDropAt &&
            new Date(
              tier.nextPriceDropAt,
            ).getTime() > now
              ? new Date(
                tier.nextPriceDropAt,
              ).getTime()
              : null

          const countdown =
            nextDrop
              ? countdownText(
                nextDrop,
                now,
                "drop",
              )
              : null

          const soldOut =
            tier.remainingQuantity === 0

          const remaining =
            tier.remainingQuantity ?? null

          // Same rule as the single ticket view: only real scarcity.
          const showRemaining =
            remaining !== null &&
            remaining > 0 &&
            (remaining <= 25 ||
              (typeof tier.totalQuantity === "number" &&
                tier.totalQuantity > 0 &&
                remaining / tier.totalQuantity < 0.3))

          // A drop is due but not applied yet (not "final").
          const dropsPending =
            !tier.stageMode &&
            !nextDrop &&
            Boolean(tier.nextPriceDropAt) &&
            (tier.dropsLeft ?? 0) > 0

          const showFloor =
            !soldOut &&
            typeof tier.lowestPrice === "number" &&
            typeof tier.dropsLeft === "number" &&
            tier.dropsLeft > 0 &&
            tier.lowestPrice < tier.currentPrice

          return (
            <li key={tier.id ?? index}>
              <a
                href="#tickets"
                onClick={() => {
                  // Choose this ticket type in the selector below, too.
                  if (tier.id) {
                    window.dispatchEvent(
                      new CustomEvent(PICK_TICKET_TIER_EVENT, {
                        detail: tier.id,
                      }),
                    )
                  }
                }}
                className="flex items-start gap-3 py-3 transition hover:opacity-85"
              >
                <span className="min-w-0 flex-1">
                  <span
                    className={`block text-[15px] font-black ${
                      soldOut
                        ? "text-white/45"
                        : "text-white"
                    }`}
                  >
                    {tier.name}
                  </span>

                  {soldOut ? null : showRemaining ? (
                    <span className="mt-0.5 block text-[13px] font-extrabold text-[#ffb547]">
                      {remaining <= 25
                        ? t("onlyLeft", { count: remaining })
                        : t("left", { count: remaining })}
                    </span>
                  ) : remaining === null &&
                    tier.fewLeft ? (
                    <span className="mt-0.5 block text-[13px] font-extrabold text-[#ffb547]">
                      {t("fewLeft")}
                    </span>
                  ) : null}

                  {showFloor && (
                    <span className="mt-0.5 block text-xs text-white/72">
                      {t("rowFloor", {
                        price: money(
                          tier,
                          tier.lowestPrice ?? 0,
                        ),
                        count: tier.dropsLeft ?? 0,
                      })}
                    </span>
                  )}
                </span>

                <span className="flex max-w-[48%] flex-col items-end gap-1 text-right">
                  <span
                    className={`text-base font-black ${
                      soldOut
                        ? "text-white/45"
                        : "text-[#c7ff1a]"
                    }`}
                  >
                    {money(
                      tier,
                      tier.currentPrice,
                    )}
                  </span>

                  {soldOut ? (
                    <span className="text-xs font-bold text-white/78">
                      {t("soldOut")}
                    </span>
                  ) : countdown ? (
                    <span className="flex items-center gap-1.5">
                      <LogoBadge size={14} />
                      <span
                        className={`text-xs tabular-nums ${
                          countdown.stage === "live"
                            ? "font-black text-[#c7ff1a]"
                            : "font-bold text-white/78"
                        }`}
                      >
                        {countdown.stage === "date"
                          ? t("rowDropsAt", {
                            time: countdown.time,
                          })
                          : t("rowDropsIn", {
                            time: countdown.time,
                          })}
                      </span>
                    </span>
                  ) : dropsPending ? (
                    // The drop time has passed; the price is being updated.
                    <span className="text-xs font-black text-[#c7ff1a]">
                      {t("droppingNow")}
                    </span>
                  ) : tier.stageMode &&
                    (tier.dropsLeft ?? 0) > 0 ? null : (
                    <span className="text-xs font-bold text-white/78">
                      {t("finalPrice")}
                    </span>
                  )}
                </span>
              </a>
            </li>
          )
        })}
      </ul>

      {guarantee &&
        sorted.some(
          (tier) =>
            !tier.stageMode &&
            tier.nextPriceDropAt,
        ) && (
        <div className="flex gap-3 rounded-2xl border border-[#c7ff1a]/55 bg-[#c7ff1a]/[0.08] p-3.5">
          <LogoBadge size={36} />

          <div>
            <p className="text-sm font-black text-[#c7ff1a]">
              {t("guaranteeTitle")}
            </p>

            <p className="mt-1 text-[13px] leading-5 text-white/85">
              {t("guaranteeBody")}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

function BuyNowLines({
  tier,
  guarantee,
  formatMoney,
}: {
  tier: HeroCountdownTier
  guarantee: boolean
  formatMoney: (amount: number) => string
}) {
  const t =
    useTranslations(
      "PriceCountdown",
    )

  const remaining =
    tier.remainingQuantity ?? null

  const soldShare =
    tier.totalQuantity &&
    tier.totalQuantity > 0
      ? Math.min(
        100,
        Math.round(
          ((tier.soldQuantity ?? 0) /
            tier.totalQuantity) *
          100,
        ),
      )
      : null

  const soldSince =
    tier.soldSinceLastDrop ?? 0

  // Only when it is real scarcity: "1,000 left" would tell buyers there is
  // no hurry. 25 or fewer, or under 30% of the ticket type left.
  const showRemaining =
    remaining !== null &&
    remaining > 0 &&
    (remaining <= 25 ||
      (typeof tier.totalQuantity === "number" &&
        tier.totalQuantity > 0 &&
        remaining / tier.totalQuantity < 0.3))

  // The lowest price the ticket can really reach (not the floor setting,
  // which can be far below where the schedule ends).
  const showFloor =
    typeof tier.lowestPrice === "number" &&
    typeof tier.dropsLeft === "number" &&
    tier.dropsLeft > 0 &&
    tier.lowestPrice < tier.currentPrice

  return (
    <div className="mt-3 flex flex-col gap-3">
      {remaining === null &&
        tier.fewLeft && (
        <p className="px-1 text-sm font-black text-[#ffb547]">
          {t("fewLeft")}
        </p>
      )}

      {showRemaining && (
        <div className="px-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="text-sm font-black text-[#ffb547]">
              {remaining <= 25
                ? t("onlyLeft", { count: remaining })
                : t("left", { count: remaining })}
            </p>

            {soldSince >= 2 && (
              <p className="text-xs text-white/72">
                {t("soldSince", { count: soldSince })}
              </p>
            )}
          </div>

          {soldShare !== null && (
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#22252b]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#ffb547] to-[#ff65d8]"
                style={{
                  width: `${Math.max(4, soldShare)}%`,
                }}
              />
            </div>
          )}
        </div>
      )}

      {showFloor && (
        <p className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#111316] px-3.5 py-2.5 text-sm text-white/88">
          <ArrowDownToLine
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-[#45dfff]"
          />
          <span>
            {t.rich("floor", {
              price: formatMoney(tier.lowestPrice ?? 0),
              count: tier.dropsLeft ?? 0,
              b: (chunks) => (
                <b className="font-black text-white">
                  {chunks}
                </b>
              ),
            })}
          </span>
        </p>
      )}

      {guarantee && (
        <div className="flex gap-3 rounded-2xl border border-[#c7ff1a]/55 bg-[#c7ff1a]/[0.08] p-3.5">
          <LogoBadge size={36} />

          <div>
            <p className="text-sm font-black text-[#c7ff1a]">
              {t("guaranteeTitle")}
            </p>

            <p className="mt-1 text-[13px] leading-5 text-white/85">
              {t("guaranteeBody")}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
