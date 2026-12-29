"use client"

import {
    Store,
    TrendingDown,
    X,
} from "lucide-react"
import {
    Expandable,
    HoldToConfirm,
    ProgressButton,
} from "@/components/motion"
import {
    useRouter,
} from "next/navigation"
import {
    useMemo,
    useState,
} from "react"
import {
    useFormatter,
    useTranslations,
} from "next-intl"
import {
    RESALE_SELLER_FEE_RATE_BPS,
    calculateResaleFees,
} from "@/lib/commerce/resaleRules"

import {
    PricingStrategyOptions,
    PricingStrategyPriceMap,
} from "@/components/events/PricingStrategySelector"

import {
    toMajorUnits,
    toMinorUnits,
} from "@/lib/pricing/currencyUnits"

import {
    planResalePriceDrop,
} from "@/lib/pricing/planResalePriceDrop"

import type {
    ResalePricingSummary,
} from "@/lib/pricing/resalePriceDrops"

import type {
    TicketPricingOption,
} from "@/types/price-drop"

interface TicketResaleControlsProps {
    ticketId: string

    listingId:
    | string
    | null

    listingStatus:
    | "active"
    | "reserved"
    | null

    currency: string

    acquisitionPrice:
    number

    // The seller's live listing (minor units) and its price-drop schedule.
    listing?:
    | {
        currentPrice: number
        minimumPrice: number
        pricing:
        | ResalePricingSummary
        | null
    }
    | null

    // Price drops run until the event starts, like a promoter's tickets.
    eventStartsAt?:
    | string
    | null

    timezone?: string

    status:
    | "active"
    | "listed_for_resale"
}

export function TicketResaleControls({
    ticketId,
    listingId,
    listingStatus,
    currency,
    acquisitionPrice,
    listing = null,
    eventStartsAt = null,
    timezone = "America/Mexico_City",
    status,
}: TicketResaleControlsProps) {
    const tPricing =
        useTranslations(
            "TicketTierManager",
        )

    const t =
        useTranslations(
            "TicketResaleControls",
        )

    const ui =
        useTranslations(
            "UiSelling",
        )

    const format =
        useFormatter()

    const router =
        useRouter()

    const [
        listingPrice,
        setListingPrice,
    ] = useState(
        String(
            toMajorUnits(
                acquisitionPrice,
                currency,
            ),
        ),
    )

    const [
        minimumPrice,
        setMinimumPrice,
    ] = useState(
        String(
            toMajorUnits(
                acquisitionPrice,
                currency,
            ),
        ),
    )

    // Same options as a promoter's ticket type; Fixed Price by default.
    const [
        pricingStrategy,
        setPricingStrategy,
    ] = useState<TicketPricingOption>(
        "fixed_price",
    )

    const [
        loading,
        setLoading,
    ] = useState(false)

    const [
        error,
        setError,
    ] = useState<
        string | null
    >(null)

    const listed =
        status ===
        "listed_for_resale"

    const currencyMultiplier =
        currency === "CLP"
            ? 1
            : 100

    const maximumPrice =
        toMajorUnits(
            acquisitionPrice,
            currency,
        )

    // What the seller is paid at the typed price: the same calculation the
    // server runs, in minor units, so the preview always matches the payout.
    const payoutPreview =
        useMemo(() => {
            const price =
                Number(listingPrice)

            if (
                !Number.isFinite(price) ||
                price <= 0
            ) {
                return null
            }

            const priceMinor =
                toMinorUnits(
                    price,
                    currency,
                )

            const {
                sellerProceeds,
            } = calculateResaleFees(
                priceMinor,
            )

            const money = (
                amount: number,
            ) =>
                format.number(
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
                    },
                )

            return {
                payout:
                    money(sellerProceeds),
                price:
                    money(priceMinor),
                percentage:
                    RESALE_SELLER_FEE_RATE_BPS /
                    100,
            }
        }, [
            listingPrice,
            currency,
            format,
        ])

    async function createListing() {
        if (loading) {
            return
        }

        const parsedListingPrice =
            Number(
                listingPrice,
            )

        const dropping =
            pricingStrategy !==
            "fixed_price"

        const parsedMinimumPrice =
            dropping
                ? Number(
                    minimumPrice,
                )
                : parsedListingPrice

        if (
            !Number.isFinite(
                parsedListingPrice,
            ) ||
            !Number.isFinite(
                parsedMinimumPrice,
            ) ||
            parsedListingPrice <= 0 ||
            parsedMinimumPrice <= 0 ||
            parsedListingPrice >
            maximumPrice ||
            parsedMinimumPrice >
            parsedListingPrice
        ) {
            setError(
                t("invalidPrice"),
            )

            return
        }

        if (
            dropping &&
            parsedMinimumPrice >=
            parsedListingPrice
        ) {
            setError(
                t("priceDropRange"),
            )

            return
        }

        setLoading(true)
        setError(null)

        try {
            const response =
                await fetch(
                    "/api/resale/listings",
                    {
                        method: "POST",

                        headers: {
                            "Content-Type":
                                "application/json",
                        },

                        body:
                            JSON.stringify({
                                ticketId,

                                listingPrice:
                                    Math.round(
                                        parsedListingPrice *
                                        currencyMultiplier,
                                    ),

                                minimumPrice:
                                    Math.round(
                                        parsedMinimumPrice *
                                        currencyMultiplier,
                                    ),

                                pricingStrategy,

                                idempotencyKey:
                                    crypto.randomUUID(),
                            }),
                    },
                )

            const result =
                await response
                    .json()
                    .catch(
                        () => null,
                    )

            if (!response.ok) {
                throw new Error(
                    result?.error
                        ?.code ??
                    result?.error ??
                    "resale_listing_failed",
                )
            }

            router.refresh()
        } catch (caught) {
            const code =
                caught instanceof Error
                    ? caught.message
                    : ""

            setError(
                code ===
                    "price_drop_too_close_to_event"
                    ? t(
                        "priceDropTooClose",
                    )
                    : code ===
                        "price_drop_range_required"
                        ? t(
                            "priceDropRange",
                        )
                        : t(
                            "listingError",
                        ),
            )
        } finally {
            setLoading(false)
        }
    }

    async function cancelListing() {
        if (
            loading ||
            !listingId ||
            listingStatus ===
            "reserved"
        ) {
            return
        }

        setLoading(true)
        setError(null)

        try {
            const response =
                await fetch(
                    `/api/resale/listings/${listingId}`,
                    {
                        method:
                            "DELETE",
                    },
                )

            const result =
                await response
                    .json()
                    .catch(
                        () => null,
                    )

            if (!response.ok) {
                throw new Error(
                    result?.error
                        ?.code ??
                    result?.error ??
                    "resale_cancellation_failed",
                )
            }

            router.refresh()
        } catch {
            setError(
                t(
                    "cancellationError",
                ),
            )
        } finally {
            setLoading(false)
        }
    }

    async function stopPriceDrops() {
        if (
            loading ||
            !listingId
        ) {
            return
        }

        setLoading(true)
        setError(null)

        try {
            const response =
                await fetch(
                    `/api/resale/listings/${listingId}`,
                    {
                        method:
                            "PATCH",

                        headers: {
                            "Content-Type":
                                "application/json",
                        },

                        body:
                            JSON.stringify({
                                pricingStrategy:
                                    "fixed_price",
                            }),
                    },
                )

            if (!response.ok) {
                throw new Error(
                    "stop_failed",
                )
            }

            router.refresh()
        } catch {
            setError(
                t("priceDropStopError"),
            )
        } finally {
            setLoading(false)
        }
    }

    function money(
        amount: number,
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
            },
        )
    }

    // The same generated schedule the server will store, as a price map.
    const previewPoints =
        useMemo(() => {
            if (
                pricingStrategy ===
                "fixed_price" ||
                !eventStartsAt
            ) {
                return []
            }

            const original =
                Number(listingPrice)

            const lowest =
                Number(minimumPrice)

            if (
                !Number.isFinite(original) ||
                !Number.isFinite(lowest)
            ) {
                return []
            }

            try {
                const plan =
                    planResalePriceDrop({
                        kind:
                            "tickettock",
                        pricingStrategy,
                        originalPrice:
                            original,
                        minimumPrice:
                            lowest,
                        eventStartsAt:
                            new Date(
                                eventStartsAt,
                            ),
                        now:
                            new Date(),
                    })

                return plan.ok &&
                    plan.schedule
                    ? plan.schedule.points
                    : []
            } catch {
                return []
            }
        }, [
            pricingStrategy,
            listingPrice,
            minimumPrice,
            eventStartsAt,
        ])

    const pricing =
        listing?.pricing ??
        null

    if (listed) {
        return (
            <div className="mb-3 border-t border-line py-4">
                <p className="text-sm font-bold text-lime">
                    {t("listed")}
                </p>

                <p className="mt-1 text-xs leading-5 text-muted">
                    {listingStatus ===
                        "reserved"
                        ? t(
                            "reservedDescription",
                        )
                        : t(
                            "listedDescription",
                        )}
                </p>

                {listing &&
                    pricing &&
                    pricing.status !==
                    "cancelled" && (
                    <div className="mt-3 border-l-2 border-lime bg-surface p-3">
                        <p className="flex items-center gap-2 text-xs font-bold text-lime">
                            <TrendingDown className="h-3.5 w-3.5" />
                            {tPricing(
                                `strategies.${pricing.strategy}.title`,
                            )}
                            {" · "}
                            {t(
                                "priceNow",
                                {
                                    amount:
                                        money(
                                            listing.currentPrice,
                                        ),
                                },
                            )}
                        </p>

                        <p className="mt-1 text-xs leading-5 text-muted">
                            {pricing.nextDropAt &&
                                pricing.nextPrice !== null
                                ? t(
                                    "nextDrop",
                                    {
                                        date:
                                            format.dateTime(
                                                new Date(
                                                    pricing.nextDropAt,
                                                ),
                                                {
                                                    dateStyle:
                                                        "medium",
                                                    timeStyle:
                                                        "short",
                                                    timeZone:
                                                        timezone,
                                                },
                                            ),
                                        amount:
                                            money(
                                                pricing.nextPrice,
                                            ),
                                        minimum:
                                            money(
                                                listing.minimumPrice,
                                            ),
                                    },
                                )
                                : t(
                                    "priceDropsDone",
                                    {
                                        minimum:
                                            money(
                                                listing.minimumPrice,
                                            ),
                                    },
                                )}
                        </p>

                        {pricing.nextDropAt && (
                            <ProgressButton
                                type="button"
                                variant="secondary"
                                state={loading ? "loading" : "idle"}
                                onClick={
                                    stopPriceDrops
                                }
                                className="mt-3 disabled:opacity-50"
                            >
                                {t(
                                    "stopPriceDrops",
                                )}
                            </ProgressButton>
                        )}
                    </div>
                )}

                {listingId && (
                    <HoldToConfirm
                        tone="danger"
                        disabled={
                            loading ||
                            listingStatus ===
                            "reserved"
                        }
                        onConfirm={() => {
                            void cancelListing()
                        }}
                        holdingLabel={ui("listings.keepHolding")}
                        className="mt-4 w-full gap-2"
                    >
                        <span className="inline-flex items-center gap-2">
                            <X aria-hidden className="h-4 w-4" />
                            {listingStatus ===
                                "reserved"
                                ? t(
                                    "reserved",
                                )
                                : loading
                                    ? ui("actions.sending")
                                    : ui("resaleControls.holdToCancel")}
                        </span>
                    </HoldToConfirm>
                )}

                {error && (
                    <p
                        role="alert"
                        className="mt-3 text-xs text-danger"
                    >
                        {error}
                    </p>
                )}
            </div>
        )
    }

    return (
        <div className="mb-3 border-t border-line py-4">
            <p className="text-sm font-bold text-white">
                {t("title")}
            </p>

            <p className="mt-1 text-xs leading-5 text-muted">
                {t(
                    "maximumPrice",
                    {
                        amount:
                            format.number(
                                toMajorUnits(
                                    acquisitionPrice,
                                    currency,
                                ),
                                {
                                    style:
                                        "currency",
                                    currencyDisplay:
                                      "code",
                                    currency,
                                },
                            ),
                    },
                )}
            </p>

            <p className="mt-1 text-xs leading-5 text-muted">
                {t(
                    "feeNote",
                    {
                        percentage:
                            RESALE_SELLER_FEE_RATE_BPS /
                            100,
                    },
                )}
            </p>

            <div className="mt-4 grid gap-3">
                <label className="text-xs font-semibold text-white/82">
                    {t(
                        "listingPrice",
                    )}

                    <input
                        type="number"
                        min={0}
                        max={
                            maximumPrice
                        }
                        step={
                            currency ===
                                "CLP"
                                ? 1
                                : 0.01
                        }
                        value={
                            listingPrice
                        }
                        onChange={(
                            event,
                        ) =>
                            setListingPrice(
                                event.target
                                    .value,
                            )
                        }
                        className="tt-field mt-2 block"
                    />
                </label>

                {payoutPreview && (
                    <p className="text-xs font-semibold leading-5 text-lime">
                        {t(
                            "payoutPreview",
                            payoutPreview,
                        )}
                    </p>
                )}
            </div>

            <Expandable
                className="mt-4 border-y border-line"
                defaultOpen={pricingStrategy !== "fixed_price"}
                summary={
                    <span className="flex items-center gap-2 text-xs font-bold text-white">
                        <TrendingDown aria-hidden className="h-3.5 w-3.5 text-lime" />
                        {tPricing(
                            "priceDrops.title",
                        )}
                    </span>
                }
                meta={<span className="text-xs">{ui("resaleControls.optional")}</span>}
                bodyClassName="pb-4"
            >

                <p className="mt-1 text-xs leading-5 text-white/65">
                    {t(
                        "pricingHelp",
                    )}
                </p>

                <PricingStrategyOptions
                    strategy={
                        pricingStrategy
                    }
                    onChange={
                        setPricingStrategy
                    }
                    name={`resalePricingStrategy-${ticketId}`}
                />

                {pricingStrategy !==
                    "fixed_price" && (
                    <div className="mt-4">
                        <label className="text-xs font-semibold text-white/82">
                    {t(
                        "minimumPrice",
                    )}

                    <input
                        type="number"
                        min={0}
                        max={
                            maximumPrice
                        }
                        step={
                            currency ===
                                "CLP"
                                ? 1
                                : 0.01
                        }
                        value={
                            minimumPrice
                        }
                        onChange={(
                            event,
                        ) =>
                            setMinimumPrice(
                                event.target
                                    .value,
                            )
                        }
                        className="tt-field mt-2 block"
                    />
                </label>

                        <PricingStrategyPriceMap
                            strategy={
                                pricingStrategy
                            }
                            originalPrice={Number(
                                listingPrice,
                            ) || 0}
                            points={
                                previewPoints
                            }
                            timezone={
                                timezone
                            }
                            formatPrice={(amount) =>
                                format.number(
                                    amount,
                                )
                            }
                            startLabel={t(
                                "priceMapListed",
                            )}
                        />
                    </div>
                )}
            </Expandable>

            <ProgressButton
                type="button"
                state={loading ? "loading" : "idle"}
                onClick={
                    createListing
                }
                className="mt-4 w-full gap-2 disabled:opacity-50"
            >
                <Store aria-hidden className="h-4 w-4" />
                {t(
                    "listTicket",
                )}
            </ProgressButton>

            {error && (
                <p
                    role="alert"
                    className="mt-3 text-xs text-danger"
                >
                    {error}
                </p>
            )}
        </div>
    )
}