// components/events/TicketTierManager.tsx

"use client"

import Link from "next/link"
import {
  useRouter,
} from "next/navigation"
import {
  formatInTimeZone,
  fromZonedTime,
} from "date-fns-tz"
import {
  AlertCircle,
  ArrowLeft,
  Clock3,
  LoaderCircle,
  Pencil,
  Plus,
  Save,
  Ticket,
  Trash2,
  TrendingDown,
} from "lucide-react"
import {
  useEffect,
  useState,
  type FormEvent,
} from "react"
import {
  useFormatter,
  useLocale,
  useTranslations,
} from "next-intl"
import { PricingStrategySelector, priceDropEndAt } from "./PricingStrategySelector"
import { DateTimePicker } from "@/components/ui/DateTimePicker"
import { toMajorUnits, toMinorUnits } from "@/lib/pricing/currencyUnits"
import { lowestAllowedMinimumPrice } from "@/lib/pricing/minimumPriceRule"
import { ChoiceButtons } from "@/components/ui/ChoiceButtons"

interface ExistingTier {
  id: string
  name: string
  description: string
  currency: string

  originalPrice: number
  currentPrice: number
  minimumPrice: number

  platformCommissionRateBps:
  number

  totalQuantity: number
  soldQuantity: number
  reservedQuantity: number

  minimumPurchase: number
  maximumPurchase: number

  salesStartAt:
  | string
  | null

  salesEndAt:
  | string
  | null

  displayOrder: number
  status: string

  pricingStrategy:
  | "gentle_glide"
  | "big_steps"
  | "final_rush"
  | "fixed_price"

  pricingStartAt:
  | string
  | null

  pricingEndAt:
  | string
  | null
}

interface TicketTierManagerProps {
  eventId: string
  // True when the cover photo was already added on the first step.
  hasCoverImage?: boolean
  eventCategory: string
  eventStatus: string
  timezone: string
  salesStartAt: string | null
  salesEndAt: string | null
  // Price drops reach their lowest price by the event start, even when
  // sales go on after it (Cantina item 2).
  eventStartsAt?: string | null
  initialTiers: ExistingTier[]
  /** Currencies the promoter's payout account can receive. */
  allowedCurrencies?: string[]
  currencySource?:
  | "payout_account"
  | "event_country"
  | "not_available"
  | "any"

  /** Rising stages: tiers are fixed price, no drops. */
  ticketStages?: boolean

  /** Rising stages: each tier's stage number, by tier id. */
  stageNumbers?: Record<string, number>
}

interface CreateTierResponse {
  ok: boolean

  data?: {
    ticketTier: {
      id: string
      pricingScheduleId:
      | string
      | null
      platformCommissionRateBps:
      number
    }
  }

  error?: {
    code?: string
    details?: unknown
  }
}

// Outside the component so the lint rule sees these only run on events.
function currentIsoTime() {
  return new Date().toISOString()
}

function isMoreThanAMinuteAgo(
  date: Date,
) {
  return (
    date.getTime() <
    Date.now() - 60_000
  )
}

function toDateTimeLocal(
  value:
    | string
    | null
    | undefined,
  timezone: string,
) {
  if (!value) {
    return ""
  }

  return formatInTimeZone(
    new Date(value),
    timezone,
    "yyyy-MM-dd'T'HH:mm",
  )
}

const inputClassName =
  "mt-2 h-12 w-full rounded-xl border border-white/10 bg-[#0b0c0e] px-4 text-sm text-white outline-none transition placeholder:text-white/45 focus:border-[#c7ff1a]/60 focus:ring-2 focus:ring-[#c7ff1a]/10"

const textAreaClassName =
  "mt-2 w-full rounded-xl border border-white/10 bg-[#0b0c0e] px-4 py-3 text-sm text-white outline-none transition placeholder:text-white/45 focus:border-[#c7ff1a]/60 focus:ring-2 focus:ring-[#c7ff1a]/10"

const TICKET_PRESETS_BY_CATEGORY:
  Record<
    string,
    readonly string[]
  > = {
  sports: [
    "generalAdmission",
    "reservedSeating",
    "premiumSeating",
    "vipExperience",
  ],

  concerts: [
    "generalAdmission",
    "reservedSeating",
    "vipExperience",
    "meetAndGreet",
  ],

  nightlife: [
    "generalEntry",
    "earlyEntry",
    "vipExperience",
    "tableReservation",
  ],

  theater: [
    "orchestra",
    "mezzanine",
    "balcony",
    "vipExperience",
  ],

  festivals: [
    "generalAdmission",
    "dayPass",
    "weekendPass",
    "vipExperience",
  ],

  comedy: [
    "generalAdmission",
    "reservedSeating",
    "vipExperience",
  ],

  family: [
    "childAdmission",
    "adultAdmission",
    "familyPass",
    "generalAdmission",
  ],

  other: [
    "generalAdmission",
    "vipExperience",
  ],
}

export function TicketTierManager({
  eventId,
  eventCategory,
  eventStatus,
  timezone,
  salesStartAt,
  salesEndAt,
  eventStartsAt = null,
  initialTiers,
  allowedCurrencies = [
    "MXN",
    "USD",
    "EUR",
    "GBP",
  ],
  currencySource = "any",
  hasCoverImage = false,
  ticketStages = false,
  stageNumbers = {},
}: TicketTierManagerProps) {
  const t =
    useTranslations(
      "TicketTierManager",
    )

  const categoryPresetIds =
    TICKET_PRESETS_BY_CATEGORY[
    eventCategory
    ] ??
    TICKET_PRESETS_BY_CATEGORY
      .other

  const defaultPresetId =
    categoryPresetIds[0] ??
    "generalAdmission"

  const locale =
    useLocale()

  const format =
    useFormatter()

  const router =
    useRouter()

  const [
    tiers,
    setTiers,
  ] = useState(
    initialTiers,
  )

  const [
    selectedPresetId,
    setSelectedPresetId,
  ] = useState(
    defaultPresetId,
  )

  const [
    ticketName,
    setTicketName,
  ] = useState(
    t(
      `presets.options.${defaultPresetId}.name`,
    ),
  )

  const [
    ticketDescription,
    setTicketDescription,
  ] = useState(
    t(
      `presets.options.${defaultPresetId}.description`,
    ),
  )

  const [
    showForm,
    setShowForm,
  ] = useState(
    initialTiers.length === 0,
  )

  const [
    editingTierId,
    setEditingTierId,
  ] = useState<
    string | null
  >(null)

  const [
    deletingTierId,
    setDeletingTierId,
  ] = useState<
    string | null
  >(null)

  const editingTier =
    tiers.find(
      (tier) =>
        tier.id ===
        editingTierId,
    ) ?? null

  const [
    submitting,
    setSubmitting,
  ] = useState(false)

  const [
    errorCode,
    setErrorCode,
  ] = useState<
    string | null
  >(null)

  // Values for an error message that names an amount.
  const [
    errorValues,
    setErrorValues,
  ] = useState<
    Record<string, string>
  >({})

  // The field an error is about, outlined in red.
  const [
    invalidField,
    setInvalidField,
  ] = useState<
    string | null
  >(null)

  function showFieldError(
    field: string,
    code: string,
  ) {
    setInvalidField(field)
    setErrorCode(code)
    setSubmitting(false)

    window.setTimeout(() => {
      const input =
        document.getElementById(field)

      input?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      })
      input?.focus({
        preventScroll: true,
      })
    }, 0)
  }

  // "Start now" on a new tier's sales start.
  const [
    newTierStart,
    setNewTierStart,
  ] = useState<
    string | null
  >(null)

  // Errors show at the top of the form; bring them into view so it's clear
  // why saving didn't work.
  useEffect(() => {
    if (errorCode && !invalidField) {
      document
        .getElementById("ticket-tier-error")
        ?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        })
    }
  }, [errorCode, invalidField])

  const editable = [
    "draft",
    "rejected",
    "published",
    "paused",
  ].includes(
    eventStatus,
  )

  const eventSalesStartLocal =
    toDateTimeLocal(
      salesStartAt,
      timezone,
    )

  const eventSalesEndLocal =
    toDateTimeLocal(
      salesEndAt,
      timezone,
    )

  function selectPreset(
    presetId: string,
  ) {
    setSelectedPresetId(
      presetId,
    )

    if (
      presetId === "custom"
    ) {
      return
    }

    setTicketName(
      t(
        `presets.options.${presetId}.name`,
      ),
    )

    setTicketDescription(
      t(
        `presets.options.${presetId}.description`,
      ),
    )
  }

  function beginCreate() {
    setEditingTierId(null)
    setErrorCode(null)

    selectPreset(
      defaultPresetId,
    )

    setShowForm(true)
  }

  function beginEdit(
    tierId: string,
  ) {
    const tier =
      tiers.find(
        (item) =>
          item.id ===
          tierId,
      )

    if (!tier) {
      return
    }

    setEditingTierId(
      tierId,
    )

    setSelectedPresetId(
      "custom",
    )

    setTicketName(
      tier.name,
    )

    setTicketDescription(
      tier.description,
    )

    setErrorCode(null)
    setInvalidField(null)
    setShowForm(true)
  }

  function closeForm() {
    setEditingTierId(null)
    setErrorCode(null)
    setInvalidField(null)
    setShowForm(false)
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (
      submitting ||
      !editable
    ) {
      return
    }

    setSubmitting(true)
    setErrorCode(null)
    setInvalidField(null)

    const form =
      event.currentTarget

    const formData =
      new FormData(form)

    const getValue = (
      field: string,
    ) =>
      String(
        formData.get(field) ??
        "",
      ).trim()

    const getNumber = (
      field: string,
    ) =>
      Number(
        getValue(field),
      )

    try {
      const originalPrice =
        getNumber(
          "originalPrice",
        )

      // Rising stages: one fixed price per stage.
      const minimumPrice =
        ticketStages
          ? originalPrice
          : getNumber(
            "minimumPrice",
          )

      const currency =
        getValue(
          "currency",
        )

      const storedOriginalPrice =
        toMinorUnits(
          originalPrice,
          currency,
        )

      const storedMinimumPrice =
        toMinorUnits(
          minimumPrice,
          currency,
        )

      const pricingStrategy =
        ticketStages
          ? "fixed_price"
          : getValue(
            "pricingStrategy",
          )

      const enteredSalesStart =
        getValue(
          "salesStartAt",
        )

      const tierSalesEnd =
        getValue(
          "salesEndAt",
        )

      const editing =
        Boolean(
          editingTier,
        )

      // A new ticket tier that would start selling in the past (e.g. the
      // event's sales already opened) starts now instead.
      const startsInPast =
        !editingTier &&
        Boolean(enteredSalesStart) &&
        isMoreThanAMinuteAgo(
          fromZonedTime(
            enteredSalesStart,
            timezone,
          ),
        )

      const salesStartIso =
        enteredSalesStart
          ? startsInPast
            ? currentIsoTime()
            : fromZonedTime(
              enteredSalesStart,
              timezone,
            ).toISOString()
          : undefined

      // Price drops run from when the ticket goes on sale until the
      // event starts (or sales end, if earlier). An edited tier keeps the
      // start of its existing drops.
      const pricingStartIso =
        (editingTier
          ? editingTier.pricingStartAt
          : null) ??
        salesStartIso ??
        salesStartAt ??
        currentIsoTime()

      const pricingEndIso =
        priceDropEndAt(
          tierSalesEnd
            ? fromZonedTime(
              tierSalesEnd,
              timezone,
            )
            : new Date(salesEndAt ?? ""),
          eventStartsAt,
        ).toISOString()

      // Name the field instead of a general "something is invalid".
      if (
        pricingStrategy !==
        "fixed_price" &&
        minimumPrice >=
        originalPrice
      ) {
        showFieldError(
          "minimumPrice",
          "minimum_not_below_original",
        )
        return
      }

      // Price drops never go to free or close to it
      // (lib/pricing/minimumPriceRule.ts); the server checks this too.
      if (
        pricingStrategy !==
        "fixed_price" &&
        originalPrice > 0
      ) {
        const lowestAllowed =
          lowestAllowedMinimumPrice(
            originalPrice,
            currency,
          )

        if (
          minimumPrice <
          lowestAllowed
        ) {
          setErrorValues({
            amount:
              new Intl.NumberFormat(
                locale,
                {
                  style: "currency",
                  currency,
                  maximumFractionDigits: 0,
                },
              ).format(
                lowestAllowed,
              ),
          })
          showFieldError(
            "minimumPrice",
            "minimum_price_too_low_amount",
          )
          return
        }
      }

      const response =
        await fetch(
          editingTier
            ? `/api/promoter/events/${eventId}/ticket-tiers/${editingTier.id}`
            : `/api/promoter/events/${eventId}/ticket-tiers`,
          {
            method:
              editingTier
                ? "PATCH"
                : "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              sourceLocaleHint:
                locale === "pt-BR"
                  ? "pt-BR"
                  : locale === "en"
                    ? "en"
                    : "es-MX",

              content: {
                name:
                  getValue("name"),

                description:
                  getValue(
                    "description",
                  ),
              },

              currency:
                getValue(
                  "currency",
                ),

              originalPrice,
              minimumPrice,

              totalQuantity:
                getNumber(
                  "totalQuantity",
                ),

              minimumPurchase:
                getNumber(
                  "minimumPurchase",
                ),

              maximumPurchase:
                getNumber(
                  "maximumPurchase",
                ),

              displayOrder:
                editingTier
                  ?.displayOrder ??
                tiers.length,

              salesStartAt:
                salesStartIso,

              salesEndAt:
                tierSalesEnd
                  ? fromZonedTime(
                    tierSalesEnd,
                    timezone,
                  ).toISOString()
                  : undefined,

              ...(pricingStrategy !==
                "fixed_price"
                ? {
                  pricingSchedule: {
                    strategy:
                      pricingStrategy,

                    startAt:
                      pricingStartIso,

                    endAt:
                      pricingEndIso,
                  },
                }
                : {}),
            }),
          },
        )

      const result =
        (await response.json()) as
        CreateTierResponse

      if (
        !response.ok ||
        !result.ok ||
        !result.data
          ?.ticketTier
      ) {
        const field =
          firstInvalidField(
            result.error?.details,
          )

        if (
          result.error?.code ===
          "validation_failed" &&
          field
        ) {
          showFieldError(
            field.field,
            t.has(`errors.${field.message}`)
              ? field.message
              : `field_${field.field}`,
          )
          return
        }

        setErrorCode(
          result.error?.code ??
          "unknown_error",
        )

        return
      }

      const savedTier:
        ExistingTier = {
        id:
          editingTier?.id ??
          result.data!
            .ticketTier.id,

        name:
          getValue("name"),

        description:
          getValue(
            "description",
          ),

        currency,

        originalPrice:
          storedOriginalPrice,

        currentPrice:
          editingTier
            ? editingTier.currency !==
              currency
              ? storedOriginalPrice
              : Math.max(
                storedMinimumPrice,

                Math.min(
                  editingTier.currentPrice,
                  storedOriginalPrice,
                ),
              )
            : storedOriginalPrice,

        minimumPrice:
          storedMinimumPrice,

        platformCommissionRateBps:
          result.data!
            .ticketTier
            .platformCommissionRateBps,

        totalQuantity:
          getNumber(
            "totalQuantity",
          ),

        soldQuantity:
          editingTier
            ?.soldQuantity ?? 0,

        reservedQuantity:
          editingTier
            ?.reservedQuantity ?? 0,

        minimumPurchase:
          getNumber(
            "minimumPurchase",
          ),

        maximumPurchase:
          getNumber(
            "maximumPurchase",
          ),

        salesStartAt:
          salesStartIso ??
          null,

        salesEndAt:
          tierSalesEnd
            ? fromZonedTime(
              tierSalesEnd,
              timezone,
            ).toISOString()
            : null,

        displayOrder:
          editingTier
            ?.displayOrder ??
          tiers.length,

        status:
          editingTier?.status ??
          (
            eventStatus ===
              "published"
              ? "active"
              : eventStatus ===
                "paused"
                ? "paused"
                : "draft"
          ),

        pricingStrategy:
          pricingStrategy as
          ExistingTier["pricingStrategy"],

        pricingStartAt:
          pricingStrategy !==
            "fixed_price"
            ? pricingStartIso
            : null,

        pricingEndAt:
          pricingStrategy !==
            "fixed_price"
            ? pricingEndIso
            : null,
      }

      setTiers((current) =>
        editingTier
          ? current.map(
            (tier) =>
              tier.id ===
                editingTier.id
                ? savedTier
                : tier,
          )
          : [
            ...current,
            savedTier,
          ],
      )

      form.reset()

      setEditingTierId(null)
      setShowForm(false)
      setNewTierStart(null)

      // Back to the top, where "View my event page" is.
      window.scrollTo({
        top: 0,
        behavior: "smooth",
      })

      router.refresh()

      form.reset()

      setShowForm(false)

      router.refresh()
    } catch (error) {
      console.error(
        "Ticket tier error:",
        error,
      )

      setErrorCode(
        "network_error",
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete(
    tier: ExistingTier,
  ) {
    if (
      tier.soldQuantity > 0 ||
      tier.reservedQuantity > 0
    ) {
      setErrorCode(
        "ticket_tier_has_sales",
      )

      return
    }

    const confirmed =
      window.confirm(
        t(
          "delete.confirmation",
          {
            name:
              tier.name,
          },
        ),
      )

    if (!confirmed) {
      return
    }

    setDeletingTierId(
      tier.id,
    )

    setErrorCode(null)

    try {
      const response =
        await fetch(
          `/api/promoter/events/${eventId}/ticket-tiers/${tier.id}`,
          {
            method:
              "DELETE",
          },
        )

      const result =
        await response.json()

      if (
        !response.ok ||
        !result.ok
      ) {
        setErrorCode(
          result.error?.code ??
          "ticket_tier_deletion_failed",
        )

        return
      }

      setTiers((current) =>
        current.filter(
          (item) =>
            item.id !==
            tier.id,
        ),
      )

      if (
        editingTierId ===
        tier.id
      ) {
        closeForm()
      }

      router.refresh()
    } catch (error) {
      console.error(
        "Delete tier error:",
        error,
      )

      setErrorCode(
        "network_error",
      )
    } finally {
      setDeletingTierId(
        null,
      )
    }
  }

  return (
    <div className="mt-6">
      {tiers.length > 0 && (
        <div className="space-y-4">
          {tiers.map(
            (tier) => {
              const available =
                Math.max(
                  0,
                  tier.totalQuantity -
                  tier.soldQuantity -
                  tier.reservedQuantity,
                )

              const commissionAmount =
                Math.round(
                  tier.currentPrice *
                  (
                    tier
                      .platformCommissionRateBps /
                    10000
                  ),
                )

              const estimatedEarnings =
                tier.currentPrice -
                commissionAmount

              const commissionPercentage =
                tier
                  .platformCommissionRateBps /
                100

              const formattedCommission =
                format.number(
                  toMajorUnits(
                    commissionAmount,
                    tier.currency,
                  ),
                  {
                    style: "currency",
                    currencyDisplay: "code",
                    currency:
                      tier.currency,
                  },
                )

              const formattedEarnings =
                format.number(
                  toMajorUnits(
                    estimatedEarnings,
                    tier.currency,
                  ),
                  {
                    style: "currency",
                    currencyDisplay: "code",
                    currency:
                      tier.currency,
                  },
                )

              return (
                <div
                  key={tier.id}
                  className="setup-tier rounded-2xl border border-[#c7ff1a]/30 bg-gradient-to-br from-[#151d15] via-[#111316] to-[#10191f] p-5"
                >
                  <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
                    <div className="flex gap-4">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#c7ff1a]/10 text-[#c7ff1a]">
                        <Ticket
                          aria-hidden="true"
                          className="h-5 w-5"
                        />
                      </span>

                      <div>
                        <p className="flex flex-wrap items-center gap-2 font-bold text-white">
                          {ticketStages &&
                            stageNumbers[tier.id] && (
                              <span className="rounded-full bg-[#ff65d8]/15 px-2.5 py-0.5 text-xs font-black text-[#ff65d8]">
                                {t("tier.stage", {
                                  number:
                                    stageNumbers[tier.id],
                                })}
                              </span>
                            )}
                          {tier.name}
                        </p>

                        <p className="mt-1 text-sm text-[#45dfff]">
                          {t(
                            "tier.available",
                            {
                              count:
                                available,
                              total:
                                tier.totalQuantity,
                            },
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-4">
                      <div className="text-left sm:text-right">
                        <p className="text-lg font-bold text-[#c7ff1a]">
                          {format.number(
                            toMajorUnits(
                              tier.currentPrice,
                              tier.currency,
                            ),
                            {
                              style:
                                "currency",
                              currencyDisplay:
                                "code",

                              currency:
                                tier.currency,
                            },
                          )}
                        </p>

                        {tier.currentPrice !==
                          tier.originalPrice && (
                            <p className="mt-1 text-xs text-white/82 line-through">
                              {format.number(
                                toMajorUnits(
                                  tier.originalPrice,
                                  tier.currency,
                                ),
                                {
                                  style:
                                    "currency",
                                  currencyDisplay:
                                    "code",

                                  currency:
                                    tier.currency,
                                },
                              )}
                            </p>
                          )}

                        <div className="mt-3 space-y-1 text-xs">
                          <p className="text-white/70">
                            {t(
                              "earnings.commission",
                              {
                                percentage:
                                  commissionPercentage,
                                amount:
                                  formattedCommission,
                              },
                            )}
                          </p>

                          <p className="font-semibold text-white/65">
                            {t(
                              "earnings.estimated",
                              {
                                amount:
                                  formattedEarnings,
                              },
                            )}
                          </p>

                          <p className="text-[11px] leading-4 text-white/82">
                            {t(
                              "earnings.feeNotice",
                            )}
                          </p>
                        </div>
                      </div>

                      {editable && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              beginEdit(
                                tier.id,
                              )
                            }
                            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 text-white transition hover:border-[#c7ff1a]/40 hover:text-[#c7ff1a]"
                            aria-label={
                              t(
                                "actions.editTier",
                                {
                                  name:
                                    tier.name,
                                },
                              )
                            }
                          >
                            <Pencil className="h-4 w-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleDelete(
                                tier,
                              )
                            }
                            disabled={
                              deletingTierId ===
                              tier.id
                            }
                            className="flex h-10 w-10 items-center justify-center rounded-full border border-red-400/20 text-red-300 transition hover:border-red-400/40 hover:bg-red-400/5 disabled:opacity-40"
                            aria-label={
                              t(
                                "actions.deleteTier",
                                {
                                  name:
                                    tier.name,
                                },
                              )
                            }
                          >
                            {deletingTierId ===
                              tier.id ? (
                              <LoaderCircle className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )
            },
          )}
        </div>
      )}

      {editable &&
        !showForm && (
          <button
            type="button"
            onClick={
              beginCreate
            }
            className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[#c7ff1a]/30 px-6 text-sm font-bold text-[#c7ff1a] transition hover:bg-[#c7ff1a]/10"
          >
            <Plus
              aria-hidden="true"
              className="h-4 w-4"
            />

            {t(
              "actions.addTier",
            )}
          </button>
        )}

      {currencySource === "not_available" &&
        !editingTier && (
          <div
            role="status"
            className="mt-5 rounded-2xl border border-[#45dfff]/30 bg-[#45dfff]/[0.06] p-4"
          >
            <p className="text-sm font-extrabold text-white">
              {t("comingSoon.title")}
            </p>

            <p className="mt-1 text-xs leading-5 text-white/70">
              {t("comingSoon.description")}
            </p>
          </div>
        )}

      {showForm &&
        editable &&
        (
          currencySource !== "not_available" ||
          editingTier
        ) && (
          <form
            key={
              editingTier?.id ??
              "new-tier"
            }

            onSubmit={
              handleSubmit
            }
            className="setup-panel mt-6 space-y-6 rounded-3xl border border-white/10 bg-[#111316] p-6 sm:p-8"
          >
            <div>
              <h2 className="text-xl font-bold text-white">
                {editingTier
                  ? t(
                    "form.editTitle",
                  )
                  : t(
                    "form.title",
                  )}
              </h2>

              <p className="mt-2 text-sm text-white/75">
                {editingTier
                  ? t(
                    "form.editDescription",
                  )
                  : t(
                    "form.description",
                  )}
              </p>
            </div>

            {errorCode && (
              <div
                role="alert"
                id="ticket-tier-error"
                className="flex gap-3 rounded-2xl border border-red-400/40 bg-red-400/10 p-4 text-sm font-semibold text-red-100"
              >
                <AlertCircle
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0"
                />

                {t.has(
                  `errors.${errorCode}`,
                )
                  ? t(
                    `errors.${errorCode}`,
                    errorValues,
                  )
                  : t(
                    "errors.unknown_error",
                  )}
              </div>
            )}

            <FormGroup
              title={
                t(
                  "sections.content",
                )
              }
            >
              <div className="grid gap-5">
                <div>
                  <p
                    id="ticketPreset-label"
                    className="text-sm font-semibold text-white"
                  >
                    {t(
                      "presets.label",
                    )}
                  </p>

                  {/* Buttons in TicketTock colours; "Custom ticket" covers
                      anything not listed. */}
                  <ChoiceButtons
                    id="ticketPreset"
                    name="ticketPreset"
                    ariaLabelledBy="ticketPreset-label"
                    value={
                      selectedPresetId
                    }
                    onChange={
                      selectPreset
                    }
                    options={[
                      ...categoryPresetIds.map(
                        (presetId) => ({
                          value: presetId,
                          label: t(
                            `presets.options.${presetId}.name`,
                          ),
                        }),
                      ),
                      {
                        value: "custom",
                        label: t(
                          "presets.custom",
                        ),
                      },
                    ]}
                  />

                  <p className="mt-2 text-xs leading-5 text-white/70">
                    {t(
                      "presets.help",
                    )}
                  </p>
                </div>

                {selectedPresetId ===
                  "custom" ? (
                  <>
                    <TextField
                      id="name"
                      label={t(
                        "fields.name",
                      )}
                      value={
                        ticketName
                      }
                      onChange={
                        setTicketName
                      }
                      required
                    />

                    <TextAreaField
                      id="description"
                      label={t(
                        "fields.description",
                      )}
                      value={
                        ticketDescription
                      }
                      onChange={
                        setTicketDescription
                      }
                    />
                  </>
                ) : (
                  <div className="rounded-2xl border border-[#c7ff1a]/15 bg-[#c7ff1a]/5 p-5">
                    <p className="font-bold text-white">
                      {ticketName}
                    </p>

                    <p className="mt-2 text-sm leading-6 text-white/75">
                      {
                        ticketDescription
                      }
                    </p>

                    <input
                      type="hidden"
                      name="name"
                      value={ticketName}
                    />

                    <input
                      type="hidden"
                      name="description"
                      value={
                        ticketDescription
                      }
                    />
                  </div>
                )}
              </div>
            </FormGroup>

            <FormGroup
              title={
                t(
                  "sections.inventory",
                )
              }
            >
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <SelectField
                    id="currency"
                    label={
                      t(
                        "fields.currency",
                      )
                    }
                    defaultValue={
                      editingTier
                        ?.currency ??
                      allowedCurrencies[0] ??
                      "MXN"
                    }
                    options={
                      // An existing ticket type keeps its currency even if
                      // the rules changed since it was created.
                      editingTier &&
                        !allowedCurrencies.includes(
                          editingTier.currency,
                        )
                        ? [
                          editingTier.currency,
                          ...allowedCurrencies,
                        ]
                        : allowedCurrencies
                    }
                  />

                  {currencySource !== "any" &&
                    currencySource !== "not_available" && (
                    <p className="mt-1.5 text-xs leading-5 text-white/80">
                      {t(
                        `currencyNote.${currencySource}`,
                      )}
                    </p>
                  )}
                </div>

                <NumberField
                  invalidField={invalidField}
                  id="totalQuantity"
                  label={
                    t(
                      "fields.totalQuantity",
                    )
                  }
                  defaultValue={
                    editingTier
                      ?.totalQuantity
                  }
                  min={1}
                  required
                />

                <NumberField
                  invalidField={invalidField}
                  id="minimumPurchase"
                  label={
                    t(
                      "fields.minimumPurchase",
                    )
                  }
                  defaultValue={
                    editingTier
                      ?.minimumPurchase ??
                    1
                  }
                  min={1}
                  required
                />

                <NumberField
                  invalidField={invalidField}
                  id="maximumPurchase"
                  label={
                    t(
                      "fields.maximumPurchase",
                    )
                  }
                  min={1}
                  defaultValue={
                    editingTier
                      ?.maximumPurchase ??
                    10
                  }
                  required
                />
              </div>
            </FormGroup>

            <FormGroup
              title={
                t(
                  "sections.pricing",
                )
              }
            >
              <div className="setup-prices grid gap-5 sm:grid-cols-2">
                <NumberField
                  invalidField={invalidField}
                  id="originalPrice"
                  label={
                    t(
                      "fields.originalPrice",
                    )
                  }
                  min={0}
                  step="any"
                  defaultValue={
                    editingTier
                      ? toMajorUnits(
                        editingTier.originalPrice,
                        editingTier.currency,
                      )
                      : undefined
                  }
                  required
                />

                {!ticketStages && (
                <NumberField
                  invalidField={invalidField}
                  id="minimumPrice"
                  label={
                    t(
                      "fields.minimumPrice",
                    )
                  }
                  min={0}
                  step="any"
                  hint={t(
                    "fields.minimumPriceHint",
                  )}
                  defaultValue={
                    editingTier
                      ? toMajorUnits(
                        editingTier.minimumPrice,
                        editingTier.currency,
                      )
                      : undefined
                  }
                  required
                />
                )}
              </div>
            </FormGroup>

            <FormGroup
              title={
                t(
                  "sections.sales",
                )
              }
            >
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <DateField
                    id="salesStartAt"
                    label={t(
                      "fields.salesStartAt",
                    )}
                    defaultValue={
                      toDateTimeLocal(
                        editingTier
                          ?.salesStartAt ??
                        newTierStart ??
                        salesStartAt,
                        timezone,
                      )
                    }
                    min={
                      eventSalesStartLocal
                    }
                    max={
                      eventSalesEndLocal
                    }
                  />

                  {!editingTier && (
                    <button
                      type="button"
                      onClick={() =>
                        setNewTierStart(
                          currentIsoTime(),
                        )
                      }
                      className="mt-2 rounded-full border border-[#c7ff1a]/60 px-4 py-1.5 text-xs font-bold text-[#c7ff1a] transition hover:bg-[#c7ff1a]/10"
                    >
                      {t("actions.startNow")}
                    </button>
                  )}
                </div>

                <DateField
                  id="salesEndAt"
                  label={t(
                    "fields.salesEndAt",
                  )}
                  defaultValue={
                    toDateTimeLocal(
                      editingTier
                        ?.salesEndAt ??
                      salesEndAt,
                      timezone,
                    )
                  }
                  min={
                    eventSalesStartLocal
                  }
                  max={
                    eventSalesEndLocal
                  }
                />
              </div>
            </FormGroup>

            {ticketStages ? (
              <p className="rounded-2xl border border-[#ff65d8]/40 bg-[#ff65d8]/5 p-4 text-sm text-white/85">
                {t("stagesNote")}
              </p>
            ) : (
            <PricingStrategySelector
              key={
                editingTier?.id ??
                "new-pricing"
              }
              timezone={
                timezone
              }
              initialStrategy={
                editingTier
                  ?.pricingStrategy ??
                "gentle_glide"
              }
              eventStartsAt={
                eventStartsAt
              }
            />
            )}

            <div className="flex flex-col-reverse justify-between gap-3 border-t border-white/5 pt-6 sm:flex-row">
              <button
                type="button"
                onClick={
                  closeForm
                }
                className="h-11 rounded-full border border-white/10 px-6 text-sm font-semibold text-white transition hover:bg-white/5"
              >
                {t(
                  "actions.cancel",
                )}
              </button>

              <button
                type="submit"
                disabled={
                  submitting
                }
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#c7ff1a] px-6 text-sm font-bold text-black disabled:opacity-50"
              >
                {submitting ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin"
                  />
                ) : (
                  <Save
                    aria-hidden="true"
                    className="h-4 w-4"
                  />
                )}

                {submitting
                  ? t(
                    "actions.saving",
                  )
                  : editingTier
                    ? t(
                      "actions.update",
                    )
                    : t(
                      "actions.save",
                    )}
              </button>
            </div>
          </form>
        )}

      <div className="mt-10 flex flex-col justify-between gap-3 border-t border-white/5 pt-6 sm:flex-row">
        <Link
          href="/dashboard"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-white/10 px-6 text-sm font-semibold text-white hover:bg-white/5"
        >
          <ArrowLeft
            aria-hidden="true"
            className="h-4 w-4"
          />

          {t(
            "actions.dashboard",
          )}
        </Link>

        {/* A cancelled event has no next setup step. */}
        {eventStatus !== "cancelled" && (
        <div className="flex flex-col items-end gap-1.5">
        <button
          type="button"
          disabled={
            tiers.length === 0
          }
          onClick={() =>
            router.push(
              `/dashboard/events/${eventId}/edit?section=images`,
            )
          }
          className="h-11 rounded-full bg-[#c7ff1a] px-6 text-sm font-bold text-black disabled:cursor-not-allowed disabled:opacity-40"
        >
          {t(
            hasCoverImage
              ? "actions.continueWithCover"
              : "actions.continue",
          )}
        </button>

        {/* Say why the button is greyed out. */}
        {tiers.length === 0 && (
          <p className="text-xs font-semibold text-[#45dfff]">
            {t("saveTierFirst")}
          </p>
        )}
        </div>
        )}
      </div>
    </div>
  )
}

function FormGroup({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="space-y-5 border-t border-white/5 pt-6">
      <h3 className="font-bold text-white">
        {title}
      </h3>

      {children}
    </section>
  )
}

function TextField({
  id,
  label,
  required = false,
  value,
  onChange,
}: {
  id: string
  label: string
  required?: boolean
  value: string
  onChange: (
    value: string,
  ) => void
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="text-sm font-semibold text-white"
      >
        {label}
      </label>

      <input
        id={id}
        name={id}
        required={required}
        maxLength={120}
        className={
          inputClassName
        }
        value={value}
        onChange={(event) =>
          onChange(
            event.target.value,
          )
        }
      />
    </div>
  )
}

function TextAreaField({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: string
  onChange: (
    value: string,
  ) => void
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="text-sm font-semibold text-white"
      >
        {label}
      </label>

      <textarea
        id={id}
        name={id}
        rows={3}
        maxLength={600}
        className={
          textAreaClassName
        }
        value={value}
        onChange={(event) =>
          onChange(
            event.target.value,
          )
        }
      />
    </div>
  )
}

function NumberField({
  id,
  label,
  min,
  max,
  step,
  required = false,
  defaultValue,
  invalidField,
  hint,
}: {
  id: string
  label: string
  min?: number
  max?: number
  step?: number | "any"
  required?: boolean
  defaultValue?: number
  invalidField?: string | null
  hint?: string
}) {
  const invalid =
    invalidField === id

  return (
    <div>
      <label
        htmlFor={id}
        className="text-sm font-semibold text-white"
      >
        {label}
      </label>

      <input
        id={id}
        name={id}
        type="number"
        min={min}
        max={max}
        step={step}
        required={required}
        defaultValue={
          defaultValue
        }
        aria-invalid={invalid || undefined}
        className={
          invalid
            ? `${inputClassName} border-red-400! ring-2! ring-red-400/50!`
            : inputClassName
        }
      />

      {hint && (
        <p className="mt-1.5 text-xs font-medium text-white/70">
          {hint}
        </p>
      )}
    </div>
  )
}

function DateField({
  id,
  label,
  defaultValue,
  min,
  max,
}: {
  id: string
  label: string
  defaultValue?: string
  min?: string
  max?: string
}) {
  return (
    <DateTimePicker
      // Start fresh when switching to another tier.
      key={`${id}-${defaultValue ?? ""}`}
      id={id}
      name={id}
      label={label}
      required
      min={min || undefined}
      max={max || undefined}
      defaultValue={defaultValue}
    />
  )
}

function SelectField({
  id,
  label,
  defaultValue,
  options,
}: {
  id: string
  label: string
  defaultValue: string
  options: string[]
}) {
  return (
    <div>
      <p
        id={`${id}-label`}
        className="text-sm font-semibold text-white"
      >
        {label}
      </p>

      {/* Buttons in TicketTock colours instead of a dropdown. */}
      <ChoiceButtons
        id={id}
        name={id}
        ariaLabelledBy={`${id}-label`}
        defaultValue={
          defaultValue
        }
        options={options.map(
          (option) => ({
            value: option,
            label: option,
          }),
        )}
      />
    </div>
  )
}



// The first field the server's validation named, with its message code.
function firstInvalidField(
  details: unknown,
) {
  const fieldErrors =
    (details as {
      fieldErrors?: Record<string, string[] | undefined>
    } | null | undefined)
      ?.fieldErrors

  if (!fieldErrors) {
    return null
  }

  for (const [field, messages] of Object.entries(fieldErrors)) {
    if (messages?.length) {
      return {
        field,
        message: messages[0],
      }
    }
  }

  return null
}
