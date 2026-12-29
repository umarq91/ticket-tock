"use client"

import {
  useMemo,
  useState,
} from "react"
import {
  useFormatter,
  useTranslations,
} from "next-intl"
import {
  Check,
  RotateCcw,
} from "lucide-react"

import { HoldToConfirm } from "@/components/motion"
import {
  useRouter,
} from "next/navigation"

interface RefundableTicket {
  id: string
  publicId: string
  tierName: string
  amount: number
  currency: string
  refundable: boolean
}

interface RefundRequestFormProps {
  orderId: string
  tickets: RefundableTicket[]
}

const ZERO_DECIMAL_CURRENCIES =
  new Set([
    "CLP",
    "JPY",
    "KRW",
  ])

function toMajorUnits(
  amount: number,
  currency: string,
) {
  return ZERO_DECIMAL_CURRENCIES.has(
    currency.toUpperCase(),
  )
    ? amount
    : amount / 100
}

export function RefundRequestForm({
  orderId,
  tickets,
}: RefundRequestFormProps) {
  const t =
    useTranslations(
      "RefundRequest",
    )

  const format =
    useFormatter()

  const router =
    useRouter()

  const refundableTickets =
    useMemo(
      () =>
        tickets.filter(
          (ticket) =>
            ticket.refundable,
        ),
      [tickets],
    )

  const [
    selectedTicketIds,
    setSelectedTicketIds,
  ] = useState<string[]>([])

  const [
    reason,
    setReason,
  ] = useState("")

  const [
    submitting,
    setSubmitting,
  ] = useState(false)

  const [
    error,
    setError,
  ] = useState<string | null>(
    null,
  )

  const selectedTickets =
    refundableTickets.filter(
      (ticket) =>
        selectedTicketIds.includes(
          ticket.id,
        ),
    )

  const selectedAmount =
    selectedTickets.reduce(
      (total, ticket) =>
        total + ticket.amount,
      0,
    )

  const currency =
    selectedTickets[0]
      ?.currency ??
    refundableTickets[0]
      ?.currency ??
    "MXN"

  function toggleTicket(
    ticketId: string,
  ) {
    setSelectedTicketIds(
      (current) =>
        current.includes(
          ticketId,
        )
          ? current.filter(
            (id) =>
              id !==
              ticketId,
          )
          : [
            ...current,
            ticketId,
          ],
    )
  }

  function selectAll() {
    setSelectedTicketIds(
      refundableTickets.map(
        (ticket) =>
          ticket.id,
      ),
    )
  }

  async function submitRefund() {
    if (
      selectedTicketIds.length ===
      0
    ) {
      setError(
        t(
          "errors.selectTicket",
        ),
      )

      return
    }

    setSubmitting(true)
    setError(null)

    try {
      const response =
        await fetch(
          `/api/orders/${orderId}/refund`,
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body: JSON.stringify({
              ticketIds:
                selectedTicketIds,

              ...(reason.trim()
                ? {
                  reason:
                    reason.trim(),
                }
                : {}),
            }),
          },
        )

      const result =
        await response.json()

      if (!response.ok) {
        const errorCode =
          typeof result?.error ===
            "string"
            ? result.error
            : typeof result
              ?.error?.code ===
              "string"
              ? result.error.code
              : "unknown"

        const translatedKey =
          `apiErrors.${errorCode}`

        setError(
          t.has(translatedKey)
            ? t(
              translatedKey,
            )
            : t(
              "errors.generic",
            ),
        )

        return
      }

      setSelectedTicketIds(
        [],
      )

      setReason("")

      router.refresh()
    } catch {
      setError(
        t(
          "errors.network",
        ),
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (
    refundableTickets.length ===
    0
  ) {
    return (
      <div className="rounded-md border border-white/10 bg-white/[0.025] p-6">
        <p className="text-sm font-semibold text-white">
          {t(
            "unavailableTitle",
          )}
        </p>

        <p className="mt-2 text-sm leading-6 text-muted">
          {t(
            "unavailableDescription",
          )}
        </p>
      </div>
    )
  }

  return (
    <div className="border-t border-line py-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <h2 className="text-xl font-bold text-white">
            {t("title")}
          </h2>

          <p className="mt-2 text-sm leading-6 text-white/78">
            {t(
              "description",
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={selectAll}
          className="text-left text-sm font-semibold text-lime"
        >
          {t("selectAll")}
        </button>
      </div>

      <div className="mt-6 space-y-3">
        {refundableTickets.map(
          (ticket) => {
            const selected =
              selectedTicketIds.includes(
                ticket.id,
              )

            return (
              <button
                key={
                  ticket.id
                }
                type="button"
                onClick={() =>
                  toggleTicket(
                    ticket.id,
                  )
                }
                className={
                  selected
                    ? "flex w-full items-center gap-4 rounded-md border border-lime/40 bg-lime/5 p-4 text-left"
                    : "flex w-full items-center gap-4 rounded-md border border-white/10 p-4 text-left transition hover:border-white/20"
                }
              >
                <span
                  className={
                    selected
                      ? "flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-lime text-black"
                      : "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/20 text-transparent"
                  }
                >
                  <Check className="h-4 w-4" />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-white">
                    {
                      ticket.tierName
                    }
                  </span>

                  <span className="mt-1 block text-xs text-white/70">
                    {t(
                      "ticketReference",
                      {
                        reference:
                          ticket.publicId,
                      },
                    )}
                  </span>
                </span>

                <span className="text-sm font-bold text-white">
                  {format.number(
                    toMajorUnits(
                      ticket.amount,
                      ticket.currency,
                    ),
                    {
                      style:
                        "currency",
                      currencyDisplay:
                        "code",
                      currency:
                        ticket.currency,
                    },
                  )}
                </span>
              </button>
            )
          },
        )}
      </div>

      <label className="mt-6 block">
        <span className="text-sm font-semibold text-white">
          {t("reasonLabel")}
        </span>

        <span className="ml-2 text-xs text-white/70">
          {t("optional")}
        </span>

        <textarea
          value={reason}
          onChange={(event) =>
            setReason(
              event.target.value,
            )
          }
          maxLength={500}
          rows={4}
          placeholder={t(
            "reasonPlaceholder",
          )}
          className="tt-field mt-3 resize-none"
        />
      </label>

      <div className="mt-6 flex flex-col justify-between gap-4 border-t border-white/10 pt-6 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs text-white/70">
            {t(
              "estimatedRefund",
            )}
          </p>

          <p className="mt-1 text-xl font-bold text-lime">
            {format.number(
              toMajorUnits(
                selectedAmount,
                currency,
              ),
              {
                style:
                  "currency",
                currencyDisplay:
                  "code",
                currency,
              },
            )}
          </p>
        </div>

        <HoldToConfirm
          tone="lime"
          variant="primary"
          disabled={
            submitting ||
            selectedTicketIds.length ===
            0
          }
          onConfirm={() => {
            void submitRefund()
          }}
          doneLabel={t("submitting")}
        >
          <span className="inline-flex items-center gap-2">
            <RotateCcw aria-hidden className="h-4 w-4" />
            {submitting
              ? t(
                "submitting",
              )
              : t("submit")}
          </span>
        </HoldToConfirm>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-4 text-sm text-red-300"
        >
          {error}
        </p>
      )}

      <p className="mt-5 text-xs leading-5 text-white/70">
        {t("policyNotice")}
      </p>
    </div>
  )
}