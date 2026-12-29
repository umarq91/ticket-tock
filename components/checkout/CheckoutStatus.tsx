// components/checkout/CheckoutStatus.tsx

"use client"

import Link from "next/link"
import {
  useRouter,
} from "next/navigation"
import {
  CircleCheck,
  CircleX,
  LoaderCircle,
  Ticket,
} from "lucide-react"
import {
  useEffect,
  useState,
} from "react"
import {
  useTranslations,
} from "next-intl"

interface CheckoutStatusProps {
  orderId: string
  initialStatus: string
}

interface StatusResponse {
  ok: boolean

  data?: {
    order: {
      status: string
    }
  }
}

const finishedStatuses =
  new Set([
    "paid",
    "payment_failed",
    "expired",
    "cancelled",
    "refunded",
  ])

export function CheckoutStatus({
  orderId,
  initialStatus,
}: CheckoutStatusProps) {
  const t =
    useTranslations(
      "CheckoutSuccess",
    )

  const router =
    useRouter()

  const [
    status,
    setStatus,
  ] = useState(
    initialStatus,
  )

  useEffect(() => {
    if (
      finishedStatuses.has(
        status,
      )
    ) {
      return
    }

    let attempts = 0

    const interval =
      window.setInterval(
        async () => {
          attempts += 1

          try {
            const response =
              await fetch(
                `/api/orders/${orderId}/status`,
                {
                  cache:
                    "no-store",
                },
              )

            const result =
              (await response.json()) as
                StatusResponse

            const nextStatus =
              result.data?.order
                .status

            if (!nextStatus) {
              return
            }

            setStatus(
              nextStatus,
            )

            if (
              finishedStatuses.has(
                nextStatus,
              )
            ) {
              window.clearInterval(
                interval,
              )

              router.refresh()
            }
          } catch {}

          if (attempts >= 30) {
            window.clearInterval(
              interval,
            )
          }
        },
        2000,
      )

    return () => {
      window.clearInterval(
        interval,
      )
    }
  }, [
    orderId,
    router,
    status,
  ])

  if (status === "paid") {
    return (
      <div className="text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-md bg-lime/10 text-lime">
          <CircleCheck
            aria-hidden="true"
            className="h-8 w-8"
          />
        </span>

        <h1 className="tt-display mt-3 text-4xl leading-tight text-white sm:text-5xl">
          {t("paid.title")}
        </h1>

        <p className="mt-3 text-sm leading-6 text-white/78">
          {t(
            "paid.description",
          )}
        </p>

        <Link
          href="/tickets"
          className="tt-primary mt-8"
        >
          <Ticket
            aria-hidden="true"
            className="h-4 w-4"
          />

          {t(
            "paid.viewTickets",
          )}
        </Link>
      </div>
    )
  }

  if (
    [
      "payment_failed",
      "expired",
      "cancelled",
    ].includes(status)
  ) {
    return (
      <div className="text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-md bg-red-400/10 text-red-300">
          <CircleX
            aria-hidden="true"
            className="h-8 w-8"
          />
        </span>

        <h1 className="tt-display mt-3 text-4xl leading-tight text-white sm:text-5xl">
          {t("failed.title")}
        </h1>

        <p className="mt-3 text-sm leading-6 text-white/78">
          {t(
            "failed.description",
          )}
        </p>

        <Link
          href="/events"
          className="tt-primary mt-8"
        >
          {t(
            "failed.returnToEvents",
          )}
        </Link>
      </div>
    )
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="text-center"
    >
      <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-md bg-lime/10 text-lime">
        <LoaderCircle
          aria-hidden="true"
          className="h-8 w-8 animate-spin"
        />
      </span>

      <h1 className="tt-display mt-3 text-4xl leading-tight text-white sm:text-5xl">
        {t("processing.title")}
      </h1>

      <p className="mt-3 text-sm leading-6 text-white/78">
        {t(
          "processing.description",
        )}
      </p>

      <p className="mt-4 text-xs text-white/65">
        {t(
          "processing.keepOpen",
        )}
      </p>
    </div>
  )
}