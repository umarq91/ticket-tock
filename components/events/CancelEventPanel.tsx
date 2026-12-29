"use client"

import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  LoaderCircle,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from "lucide-react"
import {
  useRouter,
} from "next/navigation"
import {
  useState,
} from "react"
import {
  useFormatter,
  useTranslations,
} from "next-intl"

import {
  toMajorUnits,
} from "@/lib/pricing/currencyUnits"

interface CancelEventPanelProps {
  eventId: string
  eventTitle: string
  status: string
  cancellationReason?: string | null
  isAdmin?: boolean
  // A promoter's open request to cancel (sales are paused meanwhile).
  cancellationRequest?: {
    requestedAt: string
    reason: string
  } | null
}

interface CancellationSummary {
  ordersToRefund: number
  refundsStarted: number
  refundsAlreadyDone: number
  refundsFailed: number
  failureReasons?: string[]
  resaleRefundsStarted?: number
  resaleTicketsNeedingManualRefund: number
  emailsSent: number
}

interface CancellationPreview {
  ordersToRefund: number
  resaleOrdersToRefund: number
  totals: {
    currency: string
    amount: number
  }[]
}

interface CancelEventResponse {
  ok: boolean
  error?: string
  summary?: CancellationSummary
  request?: {
    status: "cancellation_requested"
    requestedAt: string
  }
}

const CANCELLABLE = [
  "pending_review",
  "published",
  "paused",
]

export function CancelEventPanel({
  eventId,
  eventTitle,
  status,
  cancellationReason,
  isAdmin = false,
  cancellationRequest = null,
}: CancelEventPanelProps) {
  const t =
    useTranslations(
      "CancelEvent",
    )

  const format =
    useFormatter()

  const router =
    useRouter()

  const [
    open,
    setOpen,
  ] = useState(false)

  const [
    reason,
    setReason,
  ] = useState("")

  const [
    confirmation,
    setConfirmation,
  ] = useState("")

  const [
    working,
    setWorking,
  ] = useState(false)

  const [
    errorCode,
    setErrorCode,
  ] = useState<string | null>(null)

  const [
    summary,
    setSummary,
  ] = useState<CancellationSummary | null>(null)

  const [
    preview,
    setPreview,
  ] = useState<CancellationPreview | null>(null)

  const [
    requiresApproval,
    setRequiresApproval,
  ] = useState(false)

  const [
    requestedAt,
    setRequestedAt,
  ] = useState<string | null>(
    cancellationRequest?.requestedAt ??
    null,
  )

  const cancelled =
    status === "cancelled"

  if (
    !cancelled &&
    !CANCELLABLE.includes(status)
  ) {
    return null
  }

  const confirmed =
    confirmation.trim().toLowerCase() ===
    eventTitle.trim().toLowerCase()

  function formatAmount(
    amount: number,
    currency: string,
  ) {
    const code =
      currency.toUpperCase()

    return format.number(
      toMajorUnits(
        amount,
        code,
      ),
      {
        style: "currency",
        currency: code,
        currencyDisplay: "code",
      },
    )
  }

  async function loadPreview() {
    try {
      const response =
        await fetch(
          `/api/promoter/events/${eventId}/cancel`,
        )

      const result =
        (await response.json()) as {
          ok: boolean
          preview?: CancellationPreview
          requiresApproval?: boolean
        }

      if (
        response.ok &&
        result.ok &&
        result.preview
      ) {
        setPreview(result.preview)
        setRequiresApproval(
          Boolean(
            result.requiresApproval,
          ),
        )
      }
    } catch (error) {
      console.error(
        "Cancellation preview error:",
        error,
      )
    }
  }

  function openForm() {
    setOpen(true)
    void loadPreview()
  }

  async function send(
    url: string,
    body: Record<string, string>,
  ) {
    if (working) {
      return
    }

    setWorking(true)
    setErrorCode(null)

    try {
      const response =
        await fetch(
          url,
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body: JSON.stringify(body),
          },
        )

      const result =
        (await response.json()) as
          CancelEventResponse & {
            status?: string
          }

      if (
        !response.ok ||
        !result.ok
      ) {
        setErrorCode(
          result.error ??
            "generic",
        )

        return
      }

      if (result.request) {
        setRequestedAt(
          result.request.requestedAt,
        )
      }

      if (result.summary) {
        setSummary(result.summary)
      }

      setOpen(false)
      router.refresh()
    } catch (error) {
      console.error(
        "Cancel event error:",
        error,
      )

      setErrorCode("network")
    } finally {
      setWorking(false)
    }
  }

  function runCancellation(
    cancellationText: string,
  ) {
    return send(
      `/api/promoter/events/${eventId}/cancel`,
      {
        reason:
          cancellationText,
      },
    )
  }

  function decide(
    action: "approve" | "reject",
  ) {
    return send(
      `/api/admin/events/${eventId}/cancellation-request`,
      {
        action,
      },
    )
  }

  const errorMessage =
    errorCode
      ? t.has(`errors.${errorCode}`)
        ? t(`errors.${errorCode}`)
        : t("errors.generic")
      : null

  const previewLine =
    preview &&
    (preview.ordersToRefund > 0 ||
      preview.resaleOrdersToRefund > 0)
      ? preview.totals.length === 0
        // Amounts hidden: this person may not see money.
        ? t("preview.totalNoAmount", {
          orders:
            preview.ordersToRefund +
            preview.resaleOrdersToRefund,
        })
        : t("preview.total", {
        orders:
          preview.ordersToRefund +
          preview.resaleOrdersToRefund,
        amount:
          preview.totals
            .map(({ amount, currency }) =>
              formatAmount(
                amount,
                currency,
              ),
            )
            .join(" + "),
      })
      : preview
        ? t("preview.none")
        : null

  if (cancelled || summary) {
    const failed =
      summary?.refundsFailed ?? 0

    return (
      <section className="mt-6 rounded-3xl border border-red-400/20 bg-red-400/[0.04] p-6">
        <div className="flex items-start gap-3">
          <XCircle
            aria-hidden="true"
            className="mt-0.5 h-5 w-5 shrink-0 text-red-300"
          />

          <div className="min-w-0 flex-1">
            <p className="text-base font-black text-white">
              {t("cancelled.title")}
            </p>

            {cancellationReason && (
              <p className="mt-2 whitespace-pre-line text-sm leading-6 text-white/80">
                {t("cancelled.reason")}{" "}
                {cancellationReason}
              </p>
            )}

            {summary && (
              <ul className="mt-4 space-y-2 text-sm leading-6 text-white/85">
                <li className="flex items-center gap-2">
                  <CheckCircle2
                    aria-hidden="true"
                    className="h-4 w-4 text-[#c7ff1a]"
                  />
                  {summary.ordersToRefund === 0 &&
                    (summary.resaleRefundsStarted ?? 0) === 0
                    ? t("summary.allDone")
                    : t("summary.refunded", {
                      count:
                        summary.refundsStarted +
                        summary.refundsAlreadyDone,
                      total:
                        summary.ordersToRefund,
                    })}
                </li>

                {(summary.resaleRefundsStarted ?? 0) > 0 && (
                  <li className="flex items-center gap-2">
                    <CheckCircle2
                      aria-hidden="true"
                      className="h-4 w-4 text-[#c7ff1a]"
                    />
                    {t("summary.resaleRefunded", {
                      count:
                        summary.resaleRefundsStarted ?? 0,
                    })}
                  </li>
                )}

                {summary.emailsSent > 0 && (
                  <li className="flex items-center gap-2">
                    <CheckCircle2
                      aria-hidden="true"
                      className="h-4 w-4 text-[#c7ff1a]"
                    />
                    {t("summary.emailed", {
                      count:
                        summary.emailsSent,
                    })}
                  </li>
                )}

                {failed > 0 && (
                  <li className="flex items-center gap-2 text-red-200">
                    <AlertTriangle
                      aria-hidden="true"
                      className="h-4 w-4"
                    />
                    {t("summary.failed", {
                      count: failed,
                    })}
                  </li>
                )}

                {failed > 0 &&
                  summary?.failureReasons?.map(
                    (failureReason) => (
                      <li
                        key={failureReason}
                        className="break-words pl-6 font-mono text-[11px] text-red-200/70"
                      >
                        {failureReason}
                      </li>
                    ),
                  )}

                {summary.resaleTicketsNeedingManualRefund > 0 && (
                  <li className="flex items-center gap-2 text-amber-200">
                    <AlertTriangle
                      aria-hidden="true"
                      className="h-4 w-4"
                    />
                    {t("summary.resale", {
                      count:
                        summary.resaleTicketsNeedingManualRefund,
                    })}
                  </li>
                )}
              </ul>
            )}

            <p className="mt-4 text-sm leading-6 text-white/75">
              {t("cancelled.retryHelp")}
            </p>

            <button
              type="button"
              onClick={() =>
                runCancellation(
                  cancellationReason ??
                    "Event cancelled",
                )
              }
              disabled={working}
              className="mt-4 inline-flex h-10 items-center justify-center gap-2 rounded-full border border-white/15 px-5 text-xs font-bold text-white transition hover:border-white/30 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {working ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin"
                />
              ) : (
                <RotateCcw
                  aria-hidden="true"
                  className="h-4 w-4"
                />
              )}
              {t("cancelled.retry")}
            </button>

            {errorMessage && (
              <p
                role="alert"
                className="mt-3 text-xs font-semibold text-red-200"
              >
                {errorMessage}
              </p>
            )}
          </div>
        </div>
      </section>
    )
  }

  // An open request: sales are paused while TicketTock reviews it.
  if (requestedAt) {
    return (
      <section className="mt-6 rounded-3xl border border-[#ff65d8]/30 bg-[#ff65d8]/[0.05] p-6">
        <div className="flex items-start gap-3">
          <Clock3
            aria-hidden="true"
            className="mt-0.5 h-5 w-5 shrink-0 text-[#ff65d8]"
          />

          <div className="min-w-0 flex-1">
            <p className="text-base font-black text-white">
              {isAdmin
                ? t("request.adminTitle")
                : t("request.promoterTitle")}
            </p>

            <p className="mt-2 text-sm leading-6 text-white/80">
              {t("request.requestedOn", {
                date: format.dateTime(
                  new Date(requestedAt),
                  {
                    dateStyle: "medium",
                    timeStyle: "short",
                  },
                ),
              })}
            </p>

            {cancellationRequest?.reason && (
              <p className="mt-2 whitespace-pre-line text-sm leading-6 text-white/80">
                {t("cancelled.reason")}{" "}
                {cancellationRequest.reason}
              </p>
            )}

            <p className="mt-3 text-sm leading-6 text-white/80">
              {isAdmin
                ? t("request.adminHelp")
                : t("request.promoterHelp")}
            </p>

            {isAdmin && (
              <>
                {!preview && (
                  <button
                    type="button"
                    onClick={() =>
                      void loadPreview()
                    }
                    className="mt-4 text-xs font-bold text-[#45dfff] underline-offset-4 hover:underline"
                  >
                    {t("preview.show")}
                  </button>
                )}

                {previewLine && (
                  <p className="mt-4 rounded-2xl border border-white/10 bg-black/30 p-3 text-base font-black text-white">
                    {previewLine}
                  </p>
                )}

                <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                  <button
                    type="button"
                    onClick={() =>
                      decide("approve")
                    }
                    disabled={working}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-red-500 px-6 text-sm font-bold text-white transition hover:bg-red-400 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {working && (
                      <LoaderCircle
                        aria-hidden="true"
                        className="h-4 w-4 animate-spin"
                      />
                    )}
                    {t("request.approve")}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      decide("reject")
                    }
                    disabled={working}
                    className="inline-flex h-11 items-center justify-center rounded-full border border-[#c7ff1a]/50 px-6 text-sm font-bold text-[#c7ff1a] transition hover:bg-[#c7ff1a]/10 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {t("request.reject")}
                  </button>
                </div>
              </>
            )}

            {errorMessage && (
              <p
                role="alert"
                className="mt-3 text-xs font-semibold text-red-200"
              >
                {errorMessage}
              </p>
            )}
          </div>
        </div>
      </section>
    )
  }

  // TicketTock style: pink accents for the serious action, the refund line
  // in big type, the review notice in blue, Keep event as the lime choice.
  return (
    <section className="mt-6 overflow-hidden rounded-3xl border-2 border-[#ff65d8]/40 bg-gradient-to-br from-[#2a1129] via-[#111316] to-[#111316] p-6 sm:p-8">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
        <div className="flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#ff65d8]/15 text-[#ff65d8]">
            <AlertTriangle
              aria-hidden="true"
              className="h-6 w-6"
            />
          </span>

          <div>
            <h2 className="text-2xl font-black tracking-[-0.02em] text-white">
              {t("title")}
            </h2>

            <p className="mt-2 max-w-xl text-base leading-7 text-white/85">
              {isAdmin
                ? t("description")
                : t("descriptionPromoter")}
            </p>
          </div>
        </div>

        {!open && (
          <button
            type="button"
            onClick={openForm}
            className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full border-2 border-[#ff65d8]/70 px-6 text-sm font-black text-[#ff8fe3] transition hover:border-[#ff65d8] hover:bg-[#ff65d8]/10"
          >
            <XCircle
              aria-hidden="true"
              className="h-4 w-4"
            />
            {t("action")}
          </button>
        )}
      </div>

      {open && (
        <div className="mt-7 space-y-5">
          {previewLine && (
            <p className="rounded-2xl border border-[#ff65d8]/40 bg-[#ff65d8]/[0.08] px-5 py-4 text-xl font-black tracking-[-0.01em] text-white">
              {previewLine}
            </p>
          )}

          {requiresApproval && (
            <div className="flex items-start gap-3 rounded-2xl border border-[#45dfff]/40 bg-[#45dfff]/[0.07] px-5 py-4">
              <ShieldCheck
                aria-hidden="true"
                className="mt-0.5 h-5 w-5 shrink-0 text-[#45dfff]"
              />
              <p className="text-base leading-7 text-white/90">
                {t("request.notice")}
              </p>
            </div>
          )}

          <label className="block">
            <span className="text-sm font-black text-[#45dfff]">
              {t("reasonLabel")}
            </span>

            <textarea
              value={reason}
              onChange={(event) =>
                setReason(
                  event.target.value,
                )
              }
              rows={3}
              maxLength={2000}
              placeholder={t(
                "reasonPlaceholder",
              )}
              className="mt-2 w-full rounded-2xl border border-white/15 bg-black/40 p-4 text-base text-white placeholder:text-white/50 transition focus:border-[#45dfff] focus:outline-none focus:ring-2 focus:ring-[#45dfff]/30"
            />
          </label>

          <label className="block">
            <span className="text-sm font-black text-[#b46bff]">
              {t("confirmLabel", {
                event: eventTitle,
              })}
            </span>

            <input
              value={confirmation}
              onChange={(event) =>
                setConfirmation(
                  event.target.value,
                )
              }
              autoComplete="off"
              className={`mt-2 h-12 w-full rounded-2xl border bg-black/40 px-4 text-base font-bold text-white transition focus:outline-none focus:ring-2 ${
                confirmed
                  ? "border-[#c7ff1a] focus:ring-[#c7ff1a]/30"
                  : "border-white/15 focus:border-[#b46bff] focus:ring-[#b46bff]/30"
              }`}
            />
          </label>

          <p className="text-sm leading-6 text-white/80">
            {requiresApproval
              ? t("request.warning")
              : t("warning")}
          </p>

          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() =>
                setOpen(false)
              }
              disabled={working}
              className="inline-flex h-12 items-center justify-center rounded-full bg-[#c7ff1a] px-7 text-sm font-black text-black transition hover:bg-[#d5ff52] disabled:opacity-40"
            >
              {t("keep")}
            </button>

            <button
              type="button"
              onClick={() =>
                runCancellation(
                  reason.trim(),
                )
              }
              disabled={
                working ||
                !confirmed ||
                reason.trim().length < 3
              }
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full border-2 border-[#ff65d8]/70 px-7 text-sm font-black text-[#ff8fe3] transition hover:border-[#ff65d8] hover:bg-[#ff65d8]/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {working ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin"
                />
              ) : (
                <XCircle
                  aria-hidden="true"
                  className="h-4 w-4"
                />
              )}
              {working
                ? t("working")
                : requiresApproval
                  ? t("request.send")
                  : t("confirm")}
            </button>
          </div>

          {errorMessage && (
            <p
              role="alert"
              className="rounded-2xl border border-[#ff65d8]/40 bg-[#ff65d8]/[0.08] px-4 py-3 text-sm font-bold text-[#ff8fe3]"
            >
              {errorMessage}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
