"use client"

import styles from "./EventStudio.module.css"

import {
  Clock3,
  TrendingDown,
} from "lucide-react"
import {
  useEffect,
  useRef,
  useState,
} from "react"
import {
  fromZonedTime,
} from "date-fns-tz"
import {
  useFormatter,
  useTranslations,
} from "next-intl"

import {
  buildPriceDropStrategy,
  type PriceDropPoint,
} from "@/lib/pricing/buildPriceDropStrategy"
import type {
  TicketPricingOption,
} from "@/types/price-drop"

interface PricingStrategySelectorProps {
  timezone: string

  initialStrategy?:
  TicketPricingOption

  // Price drops end at the earlier of ticket sales end and this.
  eventStartsAt?:
  | string
  | null
}

const OPTIONS:
  TicketPricingOption[] = [
    "gentle_glide",
    "big_steps",
    "final_rush",
    "fixed_price",
  ]

// The earlier of the ticket's sales end and the event start.
export function priceDropEndAt(
  salesEnd: Date,
  eventStartsAt:
    | string
    | null
    | undefined,
) {
  if (!eventStartsAt) {
    return salesEnd
  }

  const eventStart =
    new Date(eventStartsAt)

  return Number.isNaN(eventStart.getTime()) ||
    eventStart >= salesEnd
    ? salesEnd
    : eventStart
}

export function PricingStrategySelector({
  timezone,
  initialStrategy =
  "gentle_glide",
  eventStartsAt,
}: PricingStrategySelectorProps) {
  const t =
    useTranslations(
      "TicketTierManager",
    )

  const format =
    useFormatter()

  const containerRef =
    useRef<HTMLDivElement>(
      null,
    )

  const [
    strategy,
    setStrategy,
  ] = useState<
    TicketPricingOption
  >(initialStrategy)

  const [
    preview,
    setPreview,
  ] = useState<
    PriceDropPoint[]
  >([])

  const [
    originalPrice,
    setOriginalPrice,
  ] = useState(0)

  useEffect(() => {
    const form =
      containerRef.current
        ?.closest("form")

    if (!form) {
      return
    }

    function updatePreview() {
      const formData =
        new FormData(form!)

      const nextOriginalPrice =
        Number(
          formData.get(
            "originalPrice",
          ) ?? 0,
        )

      const minimumPrice =
        Number(
          formData.get(
            "minimumPrice",
          ) ?? 0,
        )

      const salesStartValue =
        String(
          formData.get(
            "salesStartAt",
          ) ?? "",
        )

      const salesEndValue =
        String(
          formData.get(
            "salesEndAt",
          ) ?? "",
        )

      setOriginalPrice(
        nextOriginalPrice,
      )

      if (
        strategy ===
        "fixed_price" ||
        !salesStartValue ||
        !salesEndValue ||
        nextOriginalPrice <=
        minimumPrice
      ) {
        setPreview([])
        return
      }

      try {
        const generated =
          buildPriceDropStrategy({
            strategy,

            originalPrice:
              nextOriginalPrice,

            minimumPrice,

            startAt:
              fromZonedTime(
                salesStartValue,
                timezone,
              ),

            endAt:
              priceDropEndAt(
                fromZonedTime(
                  salesEndValue,
                  timezone,
                ),
                eventStartsAt,
              ),
          })

        setPreview(
          generated.points,
        )
      } catch {
        setPreview([])
      }
    }

    updatePreview()

    form.addEventListener(
      "input",
      updatePreview,
    )

    form.addEventListener(
      "change",
      updatePreview,
    )

    return () => {
      form.removeEventListener(
        "input",
        updatePreview,
      )

      form.removeEventListener(
        "change",
        updatePreview,
      )
    }
  }, [
    strategy,
    timezone,
    eventStartsAt,
  ])

  return (
    <div
      ref={containerRef}
      className="rounded-2xl border border-white/10 bg-[#0b0c0e] p-5"
    >
      <div className="flex items-start gap-3">
        <TrendingDown
          aria-hidden="true"
          className="mt-0.5 h-5 w-5 shrink-0 text-[#c7ff1a]"
        />

        <div>
          <h3 className="text-sm font-bold text-white">
            {t(
              "priceDrops.title",
            )}
          </h3>

          <p className="mt-1 text-xs leading-5 text-white/75">
            {t(
              "priceDrops.description",
            )}
          </p>
        </div>
      </div>

      <PricingStrategyOptions
        strategy={strategy}
        onChange={setStrategy}
        name="pricingStrategy"
        options={OPTIONS}
      />

      {strategy !==
        "fixed_price" && (
          // No separate price-drop dates (Chad, 28 Nov): drops run from when
          // the ticket goes on sale until the event starts.
          <p className="mt-5 border-t border-white/5 pt-5 text-sm font-semibold text-white/80">
            {t(
              "priceDrops.automaticWindow",
            )}
          </p>
        )}

      <p className="mt-4 flex items-center gap-2 text-xs text-white/70">
        <Clock3
          aria-hidden="true"
          className="h-4 w-4"
        />

        {t(
          "priceDrops.timezone",
          {
            timezone,
          },
        )}
      </p>

      <PricingStrategyPriceMap
        strategy={strategy}
        originalPrice={originalPrice}
        points={preview}
        timezone={timezone}
        formatPrice={(amount) =>
          format.number(amount)
        }
      />
    </div>
  )
}
// The four pricing options as cards, exactly as on the promoter's ticket
// form. Shared with TockTrade listings, so sellers choose from the same
// strategies (Gentle Glide, Big Steps, Final Rush, Fixed Price).
export function PricingStrategyOptions({
  strategy,
  onChange,
  name,
  options = OPTIONS,
}: {
  strategy: TicketPricingOption
  onChange: (
    option: TicketPricingOption,
  ) => void
  name: string
  options?: TicketPricingOption[]
}) {
  const t =
    useTranslations(
      "TicketTierManager",
    )

  return (
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {options.map(
          (option) => (
            <label
              key={option}
              className={styles.strategy}
              data-selected={strategy === option}
            >
              <input
                type="radio"
                name={name}
                value={option}
                checked={
                  strategy ===
                  option
                }
                onChange={() =>
                  onChange(
                    option,
                  )
                }
                className="sr-only"
              />

              <div className={styles.strategyGraphic} aria-hidden="true">
                {(option === "gentle_glide" ? [100, 84, 68, 52, 36] : option === "big_steps" ? [100, 100, 65, 65, 30] : option === "final_rush" ? [100, 100, 100, 100, 30] : [80, 80, 80, 80, 80]).map((height, index) => <span key={index} style={{ height: `${height}%` }} />)}
              </div>
              <span className="text-sm font-bold text-white">
                {t(
                  `strategies.${option}.title`,
                )}
              </span>

              <span className="mt-2 block text-xs leading-5 text-white/75">
                {t(
                  `strategies.${option}.description`,
                )}
              </span>
            </label>
          ),
        )}
      </div>
  )
}

// The example pricing map under the options: the starting price, then each
// drop of the generated schedule (buildPriceDropStrategy).
export function PricingStrategyPriceMap({
  strategy,
  originalPrice,
  points,
  timezone,
  formatPrice,
  startLabel,
}: {
  strategy: TicketPricingOption
  originalPrice: number
  points: PriceDropPoint[]
  timezone: string
  formatPrice: (
    amount: number,
  ) => string
  // First row; defaults to "Ticket sales open".
  startLabel?: string
}) {
  const t =
    useTranslations(
      "TicketTierManager",
    )

  const format =
    useFormatter()

  return (
    <>
      {strategy !==
        "fixed_price" &&
        points.length > 0 && (
          <div className="setup-price-map mt-5 overflow-hidden rounded-2xl border border-white/10">
            <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.03] px-4 py-3">
              <span className="text-xs font-bold uppercase tracking-wider text-white/80">
                {t(
                  "preview.title",
                )}
              </span>

              <span className="text-xs text-white/70">
                {t(
                  "preview.estimate",
                )}
              </span>
            </div>

            <div className="divide-y divide-white/5">
              <div className="flex items-center justify-between px-4 py-3 text-sm">
                <span className="text-white/80">
                  {startLabel ??
                    t(
                      "preview.salesOpen",
                    )}
                </span>

                <span className="font-bold text-white">
                  {formatPrice(
                    originalPrice,
                  )}
                </span>
              </div>

              {points.map(
                (point) => (
                  <div
                    key={
                      point.dropNumber
                    }
                    className="flex items-center justify-between px-4 py-3 text-sm"
                  >
                    <span className="text-white/80">
                      {format.dateTime(
                        point.dropAt,
                        {
                          dateStyle:
                            "medium",

                          timeStyle:
                            "short",

                          timeZone:
                            timezone,
                        },
                      )}
                    </span>

                    <span className="font-bold text-[#c7ff1a]">
                      {formatPrice(
                        point.price,
                      )}
                    </span>
                  </div>
                ),
              )}
            </div>
          </div>
        )}
    </>
  )
}
