"use client"

import {
    LoaderCircle,
    ShoppingBag,
} from "lucide-react"
import {
    useState,
} from "react"
import {
    useTranslations,
} from "next-intl"

interface ResalePurchaseButtonProps {
    listingId: string

    currentUserId:
    | string
    | null

    sellerId: string
}

export function ResalePurchaseButton({
    listingId,
    currentUserId,
    sellerId,
}: ResalePurchaseButtonProps) {
    const t =
        useTranslations(
            "ResalePurchaseButton",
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

    const ownListing =
        currentUserId ===
        sellerId

    async function purchaseTicket() {
        if (
            loading ||
            ownListing
        ) {
            return
        }

        if (!currentUserId) {
            window.location.assign(
                `/signin?callbackUrl=${encodeURIComponent("/resale")}`,
            )

            return
        }

        setLoading(true)
        setError(null)

        try {
            const reservationResponse =
                await fetch(
                    `/api/resale/listings/${listingId}/reserve`,
                    {
                        method:
                            "POST",

                        headers: {
                            "Content-Type":
                                "application/json",
                        },

                        body:
                            JSON.stringify({
                                idempotencyKey:
                                    crypto.randomUUID(),
                            }),
                    },
                )

            const reservation =
                await reservationResponse
                    .json()
                    .catch(
                        () => null,
                    )

            const resaleOrderId =
                reservation
                    ?.resaleOrderId ??
                reservation
                    ?.data
                    ?.resaleOrderId ??
                reservation
                    ?.orderId ??
                reservation
                    ?.data
                    ?.orderId ??
                null

            if (
                reservationResponse
                    .status === 401
            ) {
                window.location.assign(
                    `/signin?callbackUrl=${encodeURIComponent("/resale")}`,
                )

                return
            }

            if (
                !reservationResponse.ok ||
                !resaleOrderId
            ) {
                throw new Error(
                    reservation?.error
                        ?.code ??
                    reservation?.error ??
                    "resale_reservation_failed",
                )
            }

            const checkoutResponse =
                await fetch(
                    "/api/resale/checkout/session",
                    {
                        method:
                            "POST",

                        headers: {
                            "Content-Type":
                                "application/json",
                        },

                        body:
                            JSON.stringify({
                                resaleOrderId,
                            }),
                    },
                )

            const checkout =
                await checkoutResponse
                    .json()
                    .catch(
                        () => null,
                    )

            const checkoutUrl =
                checkout?.url ??
                checkout?.data?.url ??
                checkout
                    ?.checkoutUrl ??
                checkout
                    ?.data
                    ?.checkoutUrl ??
                null

            if (
                !checkoutResponse.ok ||
                !checkoutUrl
            ) {
                throw new Error(
                    checkout?.error
                        ?.code ??
                    checkout?.error ??
                    "resale_checkout_failed",
                )
            }

            window.location.assign(
                checkoutUrl,
            )
        } catch (
        purchaseError
        ) {
            console.error(
                "Resale purchase failed:",
                purchaseError,
            )

            setError(
                t("error"),
            )

            setLoading(false)
        }
    }

    return (
        <div>
            <button
                type="button"
                disabled={
                    loading ||
                    ownListing
                }
                onClick={
                    purchaseTicket
                }
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#c7ff1a] px-6 text-sm font-bold text-black transition hover:bg-[#d5ff52] disabled:cursor-not-allowed disabled:opacity-50"
            >
                {loading ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                    <ShoppingBag className="h-4 w-4" />
                )}

                {ownListing
                    ? t("ownListing")
                    : loading
                        ? t("loading")
                        : t("purchase")}
            </button>

            {error && (
                <p
                    role="alert"
                    className="mt-3 text-center text-xs text-red-300"
                >
                    {error}
                </p>
            )}
        </div>
    )
}