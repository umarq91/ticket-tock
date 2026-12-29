"use client"

import { TockMissionPromoBlock } from "@/components/tockmission/TockMissionPromo"
import {
  useEffect,
  useState,
} from "react"
import Link from "next/link"
import {
  LoaderCircle,
  Ticket,
  TriangleAlert,
} from "lucide-react"
import {
  useTranslations,
} from "next-intl"

import { Handoff } from "@/components/motion"

interface CheckoutSuccessStatusProps {
  sessionId: string | null
  // Paid in full with TockCredit: no Stripe session.
  orderId?: string | null
}

type DisplayStatus =
  | "processing"
  | "complete"
  | "failed"

export function CheckoutSuccessStatus({
  sessionId,
  orderId = null,
}: CheckoutSuccessStatusProps) {
  const t =
    useTranslations(
      "CheckoutSuccess",
    )

  const ui =
    useTranslations(
      "UiSelling",
    )

  const [
    status,
    setStatus,
  ] = useState<DisplayStatus>(
    "processing",
  )

  const [
    orderNumber,
    setOrderNumber,
  ] = useState<string | null>(
    null,
  )

  useEffect(() => {
    let cancelled =
      false

    let attempts =
      0

    async function checkStatus() {
      attempts += 1

      try {
        const response =
          await fetch(
            sessionId
              ? `/api/checkout/status?session_id=${encodeURIComponent(
                sessionId,
              )}`
              : `/api/checkout/status?order_id=${encodeURIComponent(
                orderId ?? "",
              )}`,
            {
              cache:
                "no-store",
            },
          )

        const result =
          await response.json()

        if (
          cancelled
        ) {
          return
        }

        if (
          response.ok
        ) {
          setOrderNumber(
            result.orderNumber ??
              null,
          )

          if (
            [
              "paid",
              "partially_refunded",
              "refunded",
            ].includes(
              result.status,
            )
          ) {
            setStatus(
              "complete",
            )

            return
          }

          if (
            [
              "payment_failed",
              "expired",
              "cancelled",
            ].includes(
              result.status,
            )
          ) {
            setStatus(
              "failed",
            )

            return
          }
        }
      } catch {}

      if (
        attempts < 30 &&
        !cancelled
      ) {
        window.setTimeout(
          checkStatus,
          2000,
        )
      } else if (
        !cancelled
      ) {
        setStatus(
          "failed",
        )
      }
    }

    void checkStatus()

    return () => {
      cancelled =
        true
    }
  }, [sessionId, orderId])

  return (
    <Handoff key={status} className="w-full">
      {status ===
        "processing" && (
        <>
          <LoaderCircle className="size-14 text-lime motion-safe:animate-spin" />

          <h1 className="tt-display mt-5 text-4xl leading-[1.08] text-white">
            {t(
              "processing.title",
            )}
          </h1>

          <p className="mt-2 text-base leading-6 text-muted">
            {t(
              "processing.description",
            )}
          </p>
        </>
      )}

      {status ===
        "complete" && (
        <>
          <span className="grid size-14 place-items-center rounded-full bg-lime text-black">
            <svg aria-hidden viewBox="0 0 24 24" className="tt-check size-7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>

          <h1 className="tt-display mt-5 text-4xl leading-[1.08] text-white">
            {t(
              "complete.title",
            )}
          </h1>

          <p className="mt-2 text-base leading-6 text-muted">
            {t(
              "complete.description",
            )}
          </p>

          {orderNumber && (
            <p className="mt-2 text-sm font-semibold text-white">
              {t(
                "orderNumber",
                {
                  number:
                    orderNumber,
                },
              )}
            </p>
          )}

          <Link
            href="/tickets"
            className="tt-primary mt-6 w-full sm:w-auto"
          >
            <Ticket aria-hidden className="size-4" />
            {t(
              "viewTickets",
            )}
          </Link>

          <TockMissionPromoBlock variant="afterPurchase" />
        </>
      )}

      {status ===
        "failed" && (
        <>
          <TriangleAlert className="size-14 text-warning" />

          <h1 className="tt-display mt-5 text-4xl leading-[1.08] text-white">
            {t(
              "delayed.title",
            )}
          </h1>

          <p className="mt-2 text-base leading-6 text-muted">
            {t(
              "delayed.description",
            )}
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/tickets"
              className="tt-primary w-full sm:w-auto"
            >
              {t(
                "checkTickets",
              )}
            </Link>
            <Link
              href="/support/new"
              className="tt-secondary w-full sm:w-auto"
            >
              {ui("resaleResult.help")}
            </Link>
          </div>
        </>
      )}
    </Handoff>
  )
}