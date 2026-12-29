"use client"

import {
  useEffect,
  useMemo,
  useState,
} from "react"
import {
  LoaderCircle,
  Minus,
  Plus,
  Ticket,
} from "lucide-react"
import { PICK_TICKET_TIER_EVENT } from "./pickTicketTier"
import {
  useFormatter,
  useTranslations,
} from "next-intl"
import {
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation"
import { LocalDateTime } from "../date/LocalDateTime"
import { useCurrentTime } from "@/lib/client/useCurrentTime"
import { LogoBadge } from "@/components/events/TockCountdownBadge"
import { useCountdownText } from "@/components/events/useCountdownText"
import {
  toMajorUnits,
  toMinorUnits,
} from "@/lib/pricing/currencyUnits"
import { creditToApply } from "@/lib/pricing/tockCreditRules"

export interface PublicTicketTier {
  id: string
  name: string
  description: string

  currency:
  | "CLP"
  | "USD"
  | "EUR"
  | "GBP"

  originalPrice: number
  currentPrice: number

  availableQuantity: number
  // The real count when the promoter shows it, else null (Cantina item 5).
  remainingQuantity: number | null
  fewLeft: boolean
  minimumPurchase: number
  maximumPurchase: number

  salesStatus:
  | "coming_soon"
  | "on_sale"
  | "sales_ended"

  salesStartAt:
  | string
  | null

  totalQuantity?: number
  soldQuantity?: number

  /** Lowest price a price drop can reach. */
  floorPrice?: number

  /** The event uses rising stages instead of price drops. */
  stageMode?: boolean

  /** Rising stages: the next stage's price, once this one sells out. */
  stageNextPrice?:
  | number
  | null

  /** When the next automatic price drop happens, if one is scheduled. */
  nextPriceDropAt?:
  | string
  | null

  /** When the current wait for a drop began (the last drop, or the start). */
  lastPriceChangeAt?:
  | string
  | null

  /** Drops left before the floor or the end of the schedule. */
  dropsLeft?:
  | number
  | null

  /** Where the price ends after the drops left (major units). */
  lowestPrice?:
  | number
  | null

  /** Tickets sold since the last drop; null when counts are hidden. */
  soldSinceLastDrop?:
  | number
  | null
}

interface EventTicketSelectorProps {
  tiers:
  PublicTicketTier[]

  initialTierId?:
  string

  customerServiceFeeRateBps:
  number

  /** The customer's ready TockCredit per currency (major units). */
  tockCredit?:
  Record<string, number>
}

export function EventTicketSelector({
  tiers,
  initialTierId,
  customerServiceFeeRateBps,
  tockCredit = {},
}: EventTicketSelectorProps) {
  const t =
    useTranslations(
      "EventDetails",
    )

  const searchParams =
    useSearchParams()

  const format =
    useFormatter()

  const router =
    useRouter()

  const pathname =
    usePathname()

  const initialTier =
    tiers.find(
      (tier) =>
        tier.id ===
        initialTierId,
    ) ??
    tiers.find(
      (tier) =>
        tier.salesStatus ===
        "on_sale",
    ) ??
    tiers[0]

  const [
    selectedTierId,
    setSelectedTierId,
  ] = useState(
    initialTier?.id ??
    "",
  )

  const [
    quantity,
    setQuantity,
  ] = useState(() => {
    const minimum =
      initialTier
        ?.minimumPurchase ??
      1

    // Back from sign-in: the number picked before (?qty=), kept within
    // the ticket's limits.
    const requested =
      Number(
        searchParams.get("qty"),
      )

    if (
      !initialTier ||
      !Number.isInteger(requested) ||
      requested < minimum
    ) {
      return minimum
    }

    return Math.min(
      requested,
      initialTier.maximumPurchase,
    )
  })

  const [
    loading,
    setLoading,
  ] = useState(false)

  const [
    error,
    setError,
  ] = useState<string | null>(
    null,
  )

  const selectedTier =
    useMemo(
      () =>
        tiers.find(
          (tier) =>
            tier.id ===
            selectedTierId,
        ) ??
        tiers[0],
      [
        tiers,
        selectedTierId,
      ],
    )

  const ticketSubtotal =
    selectedTier
      ? selectedTier.currentPrice *
      quantity
      : 0

  const customerServiceFeePercentage =
    customerServiceFeeRateBps /
    100

  const unroundedCustomerServiceFee =
    ticketSubtotal *
    (
      customerServiceFeeRateBps /
      10000
    )

  const customerServiceFee =
    selectedTier
      ? selectedTier.currency ===
        "CLP"
        ? Math.round(
          unroundedCustomerServiceFee,
        )
        : Math.round(
          unroundedCustomerServiceFee *
          100,
        ) / 100
      : 0

  const fullTotal =
    ticketSubtotal +
    customerServiceFee

  // "Use TockCredit": on by default when credit is ready in this currency.
  const [
    useCredit,
    setUseCredit,
  ] = useState(true)

  const creditReady =
    selectedTier
      ? tockCredit[selectedTier.currency] ?? 0
      : 0

  // Same rule as the server (lib/pricing/tockCreditRules.ts): all of it if
  // it pays the order, else what leaves the card a charge it accepts.
  const creditUsed =
    selectedTier &&
    useCredit &&
    creditReady > 0
      ? toMajorUnits(
        creditToApply({
          orderTotal:
            toMinorUnits(
              fullTotal,
              selectedTier.currency,
            ),
          available:
            toMinorUnits(
              creditReady,
              selectedTier.currency,
            ),
          currency:
            selectedTier.currency,
        }),
        selectedTier.currency,
      )
      : 0

  const creditLeft =
    Math.max(0, creditReady - creditUsed)

  const checkoutTotal =
    Math.max(0, fullTotal - creditUsed)

  const paidWithCredit =
    creditUsed > 0 &&
    checkoutTotal === 0

  // A ticket type clicked in the rows at the top of the page.
  useEffect(() => {
    function handlePick(event: Event) {
      const tierId =
        (event as CustomEvent<string>).detail

      const tier =
        tiers.find(
          (item) =>
            item.id ===
            tierId,
        )

      if (!tier) {
        return
      }

      setSelectedTierId(tier.id)
      setQuantity(tier.minimumPurchase ?? 1)
      setError(null)
    }

    window.addEventListener(
      PICK_TICKET_TIER_EVENT,
      handlePick,
    )

    return () =>
      window.removeEventListener(
        PICK_TICKET_TIER_EVENT,
        handlePick,
      )
  }, [tiers])

  function selectTier(
    tierId: string,
  ) {
    const tier =
      tiers.find(
        (item) =>
          item.id ===
          tierId,
      )

    setSelectedTierId(
      tierId,
    )

    setQuantity(
      tier?.minimumPurchase ??
      1,
    )

    setError(null)

    const nextSearchParams =
      new URLSearchParams(
        searchParams.toString(),
      )

    nextSearchParams.set(
      "tier",
      tierId,
    )

    router.replace(
      `${pathname}?${nextSearchParams.toString()}`,
      {
        scroll: false,
      },
    )
  }

  function formatPrice(
    amount: number,
    currency: string,
  ) {
    return format.number(
      amount,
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

  async function checkout() {
    if (!selectedTier) {
      return
    }

    if (
      !selectedTier ||
      selectedTier.salesStatus !==
      "on_sale"
    ) {
      return
    }

    setLoading(true)
    setError(null)

    try {
      const response =
        await fetch(
          "/api/checkout",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              ticketTierId:
                selectedTier.id,

              quantity,

              idempotencyKey:
                crypto.randomUUID(),

              useTockCredit:
                creditReady > 0 &&
                useCredit,
            }),
          },
        )

      const result =
        await response.json()

      if (
        response.status ===
        401
      ) {
        // Come back to the same ticket type and number after signing in.
        const returnParams =
          new URLSearchParams(
            searchParams.toString(),
          )

        returnParams.set(
          "tier",
          selectedTier.id,
        )

        returnParams.set(
          "qty",
          String(quantity),
        )

        router.push(
          `/signin?callbackUrl=${encodeURIComponent(
            `${pathname}?${returnParams.toString()}#tickets`,
          )}`,
        )

        return
      }

      if (
        !response.ok ||
        !result.checkoutUrl
      ) {
        const key =
          `errors.${result.error}`

        setError(
          t.has(key)
            ? t(key)
            : t(
              "errors.checkout_failed",
            ),
        )

        return
      }

      window.location.assign(
        result.checkoutUrl,
      )
    } catch {
      setError(
        t(
          "errors.network_error",
        ),
      )
    } finally {
      setLoading(false)
    }
  }

  if (
    tiers.length === 0
  ) {
    return (
      <div className="rounded-3xl border border-white/10 bg-[#111316] p-6">
        <p className="font-semibold text-white">
          {t(
            "ticketsUnavailable",
          )}
        </p>

        <p className="mt-2 text-sm text-white/75">
          {t(
            "ticketsUnavailableDescription",
          )}
        </p>
      </div>
    )
  }

  return (
    <div
      id="tickets"
      className="scroll-mt-24 rounded-[26px] border border-white/10 bg-[#111316] p-5 sm:p-6"
    >
      {selectedTier && (
        <TickTockPrice
          tier={selectedTier}
          formatPrice={formatPrice}
        />
      )}

      <h2 className="mt-5 text-xl font-black tracking-[-0.02em] text-white first:mt-0">
        {t("chooseTickets")}
      </h2>

      <div className="mt-4 space-y-2.5">
        {tiers.map(
          (tier) => {
            const selected =
              selectedTier?.id ===
              tier.id

            return (
              <button
                key={tier.id}
                type="button"
                onClick={() =>
                  selectTier(
                    tier.id,
                  )
                }
                aria-pressed={selected}
                className={
                  selected
                    ? "w-full rounded-2xl border-2 border-[#c7ff1a] bg-[#c7ff1a]/[0.04] p-4 text-left"
                    : "w-full rounded-2xl border-2 border-white/10 p-4 text-left transition hover:border-white/25"
                }
              >
                <div className="flex justify-between gap-4">
                  <div>
                    <p className="text-base font-extrabold text-white">
                      {tier.name}
                    </p>

                    {tier.description && (
                      <p className="mt-1 text-xs leading-5 text-white/75">
                        {
                          tier.description
                        }
                      </p>
                    )}

                    {/* Counts only when the promoter shows them; sold out
                        always shows. */}
                    {tier.remainingQuantity !== null ||
                    tier.availableQuantity === 0 ? (
                      <p className="mt-1.5 text-xs font-semibold text-white/82">
                        {t(
                          "remaining",
                          {
                            count:
                              tier.remainingQuantity ??
                              0,
                          },
                        )}
                      </p>
                    ) : tier.fewLeft ? (
                      <p className="mt-1.5 text-xs font-bold text-[#ff65d8]">
                        {t("fewLeft")}
                      </p>
                    ) : null}

                    {typeof tier.stageNextPrice === "number" && (
                      <p className="mt-1.5 text-xs font-bold text-[#ff65d8]">
                        {tier.remainingQuantity !== null
                          ? t(
                            "stageNext",
                            {
                              count:
                                tier.remainingQuantity,
                              price:
                                formatPrice(
                                  tier.stageNextPrice,
                                  tier.currency,
                                ),
                            },
                          )
                          : t(
                            "stageNextNoCount",
                            {
                              price:
                                formatPrice(
                                  tier.stageNextPrice,
                                  tier.currency,
                                ),
                            },
                          )}
                      </p>
                    )}

                    {tier.salesStatus ===
                      "coming_soon" && (
                        <p className="mt-2 text-xs font-semibold text-amber-300">
                          {t(
                            "tierSalesOpen",
                          )}{" "}

                          {tier.salesStartAt && (
                            <LocalDateTime
                              value={
                                tier.salesStartAt
                              }
                            />
                          )}
                        </p>
                      )}

                    {tier.salesStatus ===
                      "sales_ended" && (
                        <p className="mt-2 text-xs font-semibold text-red-300">
                          {t(
                            "tierSalesEnded",
                          )}
                        </p>
                      )}
                  </div>

                  <div className="shrink-0 text-right">
                    {tier.originalPrice >
                      tier.currentPrice && (
                        <p className="text-xs text-white/70 line-through">
                          {formatPrice(
                            tier.originalPrice,
                            tier.currency,
                          )}
                        </p>
                      )}

                    <p className="mt-0.5 text-lg font-black text-white">
                      {formatPrice(
                        tier.currentPrice,
                        tier.currency,
                      )}
                    </p>
                  </div>
                </div>
              </button>
            )
          },
        )}
      </div>

      {selectedTier && (
        <>
          <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-5">
            <span className="text-sm font-semibold text-white">
              {t("quantity")}
            </span>

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={
                  quantity <=
                  selectedTier.minimumPurchase
                }
                onClick={() =>
                  setQuantity(
                    (
                      current,
                    ) =>
                      Math.max(
                        selectedTier.minimumPurchase,
                        current -
                        1,
                      ),
                  )
                }
                aria-label={t("decreaseQuantity")}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 text-white transition hover:border-white/40 disabled:opacity-30"
              >
                <Minus className="h-4 w-4" />
              </button>

              <span className="w-8 text-center text-lg font-black text-white">
                {quantity}
              </span>

              <button
                type="button"
                disabled={
                  quantity >=
                  Math.min(
                    selectedTier.maximumPurchase,
                    selectedTier.availableQuantity,
                  )
                }
                onClick={() =>
                  setQuantity(
                    (
                      current,
                    ) =>
                      Math.min(
                        selectedTier.maximumPurchase,
                        selectedTier.availableQuantity,
                        current +
                        1,
                      ),
                  )
                }
                aria-label={t("increaseQuantity")}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-[#c7ff1a] text-black transition hover:bg-[#d5ff52] disabled:opacity-30"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-5 rounded-2xl border border-white/5 bg-white/[0.02] p-4">
            <div className="flex items-center justify-between gap-4 text-sm">
              <span className="text-white/78">
                {t(
                  "priceBreakdown.subtotal",
                )}
              </span>

              <span className="font-semibold text-white/70">
                {formatPrice(
                  ticketSubtotal,
                  selectedTier.currency,
                )}
              </span>
            </div>

            <div className="mt-3 flex items-center justify-between gap-4 text-sm">
              <div>
                <p className="text-white/78">
                  {t(
                    "priceBreakdown.serviceFee",
                    {
                      percentage:
                        customerServiceFeePercentage,
                    },
                  )}
                </p>

                <p className="mt-1 text-[10px] leading-4 text-white/65">
                  {t(
                    "priceBreakdown.serviceFeeDescription",
                  )}
                </p>
              </div>

              <span className="shrink-0 font-semibold text-white/70">
                {formatPrice(
                  customerServiceFee,
                  selectedTier.currency,
                )}
              </span>
            </div>

            {creditUsed > 0 && (
              <div className="mt-3 flex items-center justify-between gap-4 text-sm">
                <span className="font-semibold text-[#c7ff1a]">
                  TockCredit
                </span>

                <span className="shrink-0 font-semibold text-[#c7ff1a]">
                  −{formatPrice(
                    creditUsed,
                    selectedTier.currency,
                  )}
                </span>
              </div>
            )}

            {creditReady > 0 && (
              <div className="mt-4 flex items-center gap-3 rounded-2xl border border-[#c7ff1a]/35 bg-[linear-gradient(120deg,rgba(199,255,26,0.14),rgba(69,223,255,0.1)_55%,rgba(255,101,216,0.12))] px-3.5 py-3">
                <img
                  src="/images/tock-cutout.webp"
                  alt=""
                  aria-hidden="true"
                  width={40}
                  height={44}
                  className="h-11 w-10 shrink-0 object-contain"
                />

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold text-white">
                    {t("tockCredit.use")}
                  </p>

                  <p className="text-xs text-white/75">
                    {!useCredit
                      ? t("tockCredit.ready", {
                        amount:
                          formatPrice(
                            creditReady,
                            selectedTier.currency,
                          ),
                      })
                      : creditLeft > 0
                        ? t("tockCredit.left", {
                          amount:
                            formatPrice(
                              creditLeft,
                              selectedTier.currency,
                            ),
                        })
                        : t("tockCredit.allUsed")}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={useCredit}
                  aria-label={t("tockCredit.use")}
                  onClick={() =>
                    setUseCredit(
                      (current) => !current,
                    )
                  }
                  className={`relative h-[30px] w-[52px] shrink-0 rounded-full transition focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-[#45dfff] ${
                    useCredit
                      ? "bg-[#c7ff1a]"
                      : "bg-white/20"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`absolute left-[3px] top-[3px] h-6 w-6 rounded-full transition-transform ${
                      useCredit
                        ? "translate-x-[22px] bg-[#0b0c0e]"
                        : "bg-white"
                    }`}
                  />
                </button>
              </div>
            )}

            <div className="mt-4 flex items-center justify-between gap-4 border-t border-white/10 pt-4">
              <span className="font-bold text-white">
                {t(
                  "priceBreakdown.total",
                )}
              </span>

              <span className="text-xl font-black text-white">
                {creditUsed > 0 && (
                  <span className="mr-2 text-sm font-semibold text-white/55 line-through">
                    {formatPrice(
                      fullTotal,
                      selectedTier.currency,
                    )}
                  </span>
                )}

                {formatPrice(
                  checkoutTotal,
                  selectedTier.currency,
                )}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={
              loading ||
              selectedTier.salesStatus !==
              "on_sale" ||
              selectedTier.availableQuantity <
              quantity
            }
            onClick={
              checkout
            }
            className="mt-5 inline-flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#c7ff1a] text-base font-black text-black transition hover:bg-[#d5ff52] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {loading ? (
              <LoaderCircle className="h-5 w-5 animate-spin" />
            ) : (
              <Ticket className="h-5 w-5" />
            )}

            {loading
              ? t(
                "redirecting",
              )
              : paidWithCredit
                ? t(
                  "tockCredit.getTickets",
                )
                : t(
                  "getTickets",
                )}
          </button>

          {paidWithCredit && (
            <p className="mt-2 text-center text-xs text-white/70">
              {t("tockCredit.noCard")}
            </p>
          )}

          {/* Phones: the total and buy button stay on screen while scrolling. */}
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0b0c0e]/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
            <div className="mx-auto flex max-w-xl items-center gap-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-white/60">
                  {t(
                    "barSummary",
                    {
                      count:
                        quantity,
                      tier:
                        selectedTier.name,
                    },
                  )}
                </p>

                <p className="text-xl font-black text-white">
                  {formatPrice(
                    checkoutTotal,
                    selectedTier.currency,
                  )}
                </p>

                {/* Next to Buy on phones (Cantina item 1). */}
                <BarDropCountdown
                  nextPriceDropAt={
                    selectedTier.stageMode
                      ? null
                      : selectedTier.nextPriceDropAt ??
                        null
                  }
                />
              </div>

              <button
                type="button"
                disabled={
                  loading ||
                  selectedTier.salesStatus !==
                  "on_sale" ||
                  selectedTier.availableQuantity <
                  quantity
                }
                onClick={
                  checkout
                }
                className="inline-flex h-[52px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#c7ff1a] px-6 text-base font-black text-black disabled:cursor-not-allowed disabled:opacity-40"
              >
                {loading ? (
                  <LoaderCircle className="h-5 w-5 animate-spin" />
                ) : null}

                {loading
                  ? t(
                    "redirecting",
                  )
                  : paidWithCredit
                    ? t(
                      "tockCredit.getTicketsShort",
                    )
                    : t(
                      "getTickets",
                    )}
              </button>
            </div>
          </div>
        </>
      )}

      {error && (
        <p
          role="alert"
          className="mt-4 text-sm text-red-300"
        >
          {error}
        </p>
      )}
    </div>
  )
}

function BarDropCountdown({
  nextPriceDropAt,
}: {
  nextPriceDropAt: string | null
}) {
  const now =
    useCurrentTime()

  const countdownText =
    useCountdownText()

  if (
    !nextPriceDropAt ||
    now === null
  ) {
    return null
  }

  const target =
    new Date(
      nextPriceDropAt,
    ).getTime()

  if (target <= now) {
    return null
  }

  const countdown =
    countdownText(
      target,
      now,
    )

  return (
    <p
      className={`mt-0.5 flex items-center gap-1.5 text-xs font-black ${
        countdown.stage === "live"
          ? "text-[#c7ff1a]"
          : "text-[#ff65d8]"
      }`}
    >
      <LogoBadge size={16} />
      {countdown.label}{" "}
      <span className="tabular-nums">
        {countdown.time}
      </span>
    </p>
  )
}

function TickTockPrice({
  tier,
  formatPrice,
}: {
  tier: PublicTicketTier
  formatPrice: (
    amount: number,
    currency: string,
  ) => string
}) {
  const t =
    useTranslations(
      "EventDetails.tickTock",
    )

  const now =
    useCurrentTime()

  if (tier.stageMode) {
    return typeof tier.stageNextPrice === "number"
      ? (
        <RisingStagePrice
          tier={tier}
          nextPrice={tier.stageNextPrice}
          formatPrice={formatPrice}
        />
      )
      : null
  }

  const discounted =
    tier.originalPrice >
    tier.currentPrice

  const nextDrop =
    tier.nextPriceDropAt
      ? new Date(
        tier.nextPriceDropAt,
      ).getTime()
      : null

  if (!discounted && !nextDrop) {
    return null
  }

  const percentOff =
    discounted &&
      tier.originalPrice > 0
      ? Math.round(
        (
          1 -
          tier.currentPrice /
          tier.originalPrice
        ) * 100,
      )
      : 0

  const remaining =
    nextDrop && now !== null
      ? Math.max(
        0,
        Math.floor(
          (nextDrop - now) / 1000,
        ),
      )
      : null

  const clock =
    remaining === null
      ? "--:--:--"
      : [
        Math.floor(remaining / 3600),
        Math.floor(
          (remaining % 3600) / 60,
        ),
        remaining % 60,
      ]
        .map((part) =>
          part
            .toString()
            .padStart(2, "0"),
        )
        .join(":")

  const soldShare =
    tier.totalQuantity &&
      tier.totalQuantity > 0
      ? Math.min(
        100,
        Math.round(
          (
            (tier.soldQuantity ?? 0) /
            tier.totalQuantity
          ) * 100,
        ),
      )
      : null

  return (
    <div className="rounded-2xl border-2 border-[#ff65d8] p-4 shadow-[0_0_30px_rgba(255,101,216,0.15)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-black tracking-[-0.01em] text-white">
          {t.rich("title", {
            tock: (chunks) => (
              <span className="text-[#ff65d8]">
                {chunks}
              </span>
            ),
          })}
        </p>

        {nextDrop && (
          <p className="text-xs font-bold text-white/70">
            {t("nextDrop")}{" "}
            <span className="tabular-nums text-white">
              {clock}
            </span>
          </p>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <p className="text-3xl font-black tracking-[-0.03em] text-white">
          {formatPrice(
            tier.currentPrice,
            tier.currency,
          )}
        </p>

        {discounted && (
          <>
            <p className="text-sm text-white/80 line-through">
              {formatPrice(
                tier.originalPrice,
                tier.currency,
              )}
            </p>

            <span className="rounded-md bg-[#ff65d8]/15 px-2 py-0.5 text-xs font-black text-[#ff65d8]">
              -{percentOff}%
            </span>
          </>
        )}
      </div>

      {soldShare !== null && (
        <>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-[#ff65d8]"
              style={{
                width: `${soldShare}%`,
              }}
            />
          </div>

          <p className="mt-1.5 text-xs text-white/82">
            {nextDrop &&
              tier.floorPrice !== undefined
              ? t("soldWithFloor", {
                percent: soldShare,
                floor: formatPrice(
                  tier.floorPrice,
                  tier.currency,
                ),
              })
              : t("sold", {
                percent: soldShare,
              })}
          </p>
        </>
      )}
    </div>
  )
}

function RisingStagePrice({
  tier,
  nextPrice,
  formatPrice,
}: {
  tier: PublicTicketTier
  nextPrice: number
  formatPrice: (
    amount: number,
    currency: string,
  ) => string
}) {
  const t =
    useTranslations(
      "EventDetails.tickTock",
    )

  const soldShare =
    tier.totalQuantity &&
      tier.totalQuantity > 0
      ? Math.min(
        100,
        Math.round(
          (
            (tier.soldQuantity ?? 0) /
            tier.totalQuantity
          ) * 100,
        ),
      )
      : null

  return (
    <div className="rounded-2xl border-2 border-[#c7ff1a] p-4 shadow-[0_0_30px_rgba(199,255,26,0.15)]">
      <p className="text-sm font-black tracking-[-0.01em] text-white">
        {t.rich("risingTitle", {
          tock: (chunks) => (
            <span className="text-[#c7ff1a]">
              {chunks}
            </span>
          ),
        })}
      </p>

      <div className="mt-2 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <p className="text-3xl font-black tracking-[-0.03em] text-white">
          {formatPrice(
            tier.currentPrice,
            tier.currency,
          )}
        </p>

        <span className="rounded-md bg-[#c7ff1a]/15 px-2 py-0.5 text-xs font-black text-[#c7ff1a]">
          {t("risingNext", {
            price: formatPrice(
              nextPrice,
              tier.currency,
            ),
          })}
        </span>
      </div>

      {soldShare !== null && (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-[#c7ff1a]"
            style={{
              width: `${soldShare}%`,
            }}
          />
        </div>
      )}
    </div>
  )
}
