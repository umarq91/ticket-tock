import type {
  Metadata,
} from "next"
import { eventCoverUrl } from "@/lib/events/defaultCover"
import Link from "next/link"
import Image from "next/image"
import {
  notFound,
} from "next/navigation"
import {
  ArrowLeft,
  CalendarDays,
  MapPin,
  ReceiptText,
} from "lucide-react"
import {
  Types,
} from "mongoose"
import {
  getFormatter,
  getLocale,
  getTranslations,
} from "next-intl/server"

import {
  RefundRequestForm,
} from "@/components/refunds/RefundRequestForm"
import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
  dbConnect,
} from "@/lib/dbConnect"
import { creditReturnedForOrder } from "@/lib/pricing/tockCreditSpending"
import Event from "@/models/Event"
import Order from "@/models/Order"
import Ticket from "@/models/Ticket"

export const dynamic =
  "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "OrderPage",
    )

  return {
    title:
      t("metadata.title"),

    description:
      t(
        "metadata.description",
      ),

    robots: {
      index: false,
      follow: false,
    },
  }
}

interface OrderPageProps {
  params: Promise<{
    orderId: string
  }>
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

export default async function OrderPage({
  params,
}: OrderPageProps) {
  const {
    orderId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      orderId,
    )
  ) {
    notFound()
  }

  const [
    user,
    t,
    locale,
    format,
  ] = await Promise.all([
    requireCurrentUser(),

    getTranslations(
      "OrderPage",
    ),

    getLocale(),

    getFormatter(),
  ])

  const refundText = await getTranslations("RefundRequest")

  await dbConnect()

  const order =
    await Order.findOne({
      _id: orderId,
      customerId:
        user.id,
    }).lean()

  if (!order) {
    notFound()
  }

  // TockCredit used on this order, and how much of it refunds gave back.
  const tockCreditApplied =
    order.tockCreditApplied ?? 0

  const tockCreditReturned =
    tockCreditApplied > 0
      ? await creditReturnedForOrder(
        order._id,
      )
      : 0

  // Smallest currency unit → "CLP 22,000".
  const money = (
    amount: number,
  ) =>
    format.number(
      toMajorUnits(
        amount,
        order.currency,
      ),
      {
        style:
          "currency",
        currencyDisplay:
          "code",
        currency:
          order.currency,
      },
    )

  const [
    event,
    tickets,
  ] = await Promise.all([
    Event.findById(
      order.eventId,
    )
      .select(
        "slug content startsAt timezone location coverImage",
      )
      .lean(),

    Ticket.find({
      orderId:
        order._id,

      customerId:
        user.id,
    })
      .sort({
        orderItemIndex: 1,
        ticketNumber: 1,
      })
      .lean(),
  ])

  if (!event) {
    notFound()
  }

  const useEnglish =
    locale === "en"

  const eventTitle =
    useEnglish
      ? event.content?.en
          ?.title ??
        event.content?.es
          ?.title
      : event.content?.es
          ?.title ??
        event.content?.en
          ?.title

  const cutoffHours =
    Number(
      process.env
        .REFUND_CUTOFF_HOURS ??
        48,
    )

  const refundCutoff =
    new Date(
      event.startsAt.getTime() -
        cutoffHours *
          60 *
          60 *
          1000,
    )

  const orderCanBeRefunded =
    [
      "paid",
      "partially_refunded",
    ].includes(
      order.status,
    ) &&
    new Date() <
      refundCutoff

  const refundableTickets =
    tickets.map(
      (ticket) => {
        const item =
          order.items[
            ticket.orderItemIndex
          ]

        const tierName =
          useEnglish
            ? item?.tierName
                .en ??
              item?.tierName
                .es ??
              t(
                "unknownTier",
              )
            : item?.tierName
                .es ??
              item?.tierName
                .en ??
              t(
                "unknownTier",
              )

        return {
          id:
            ticket._id.toString(),

          publicId:
            ticket.publicId,

          tierName,

          amount:
            item?.unitPrice ??
            0,

          currency:
            order.currency,

          refundable:
            orderCanBeRefunded &&
            ticket.status ===
              "active",
        }
      },
    )

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-background">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <Link
          href="/tickets"
          className="inline-flex items-center gap-2 text-sm font-semibold text-white/78 transition hover:text-lime"
        >
          <ArrowLeft className="h-4 w-4" />
          {t("backToTickets")}
        </Link>

        <div className="tt-handoff mt-8 overflow-hidden">
          <Image
            width={960}
            height={240}
            unoptimized
            src={eventCoverUrl(event)}
            alt=""
            className="h-32 w-full rounded-xl object-cover sm:h-60"
          />

          <div className="pt-6">
            <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-start">
              <div>
                <p className="tt-mono wrap-anywhere text-sm uppercase text-lime">
                  {t(
                    "orderNumber",
                    {
                      number:
                        order.orderNumber,
                    },
                  )}
                </p>

                <h1 className="tt-display mt-3 text-5xl leading-tight text-white sm:text-6xl">
                  {eventTitle ??
                    t(
                      "unknownEvent",
                    )}
                </h1>

                <div className="mt-5 space-y-2 text-sm text-white/78">
                  <p className="flex items-center gap-2">
                    <CalendarDays className="h-4 w-4" />

                    {format.dateTime(
                      event.startsAt,
                      {
                        dateStyle:
                          "medium",

                        timeStyle:
                          "short",

                        timeZone:
                          event.timezone,
                      },
                    )}
                  </p>

                  <p className="flex items-center gap-2">
                    <MapPin className="h-4 w-4" />

                    {
                      event.location
                        .venueName
                    }
                    ,{" "}
                    {
                      event.location
                        .city
                    }
                  </p>
                </div>
              </div>

              <OrderStatusBadge
                label={t(
                  `statuses.${order.status}`,
                )}
              />
            </div>
          </div>
        </div>

        {refundableTickets.some(ticket => ticket.refundable) && (
          <details className="tt-card mt-8 px-5 sm:px-6">
            <summary className="tt-primary my-4 w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              {refundText("title")}
            </summary>
            <RefundRequestForm orderId={order._id.toString()} tickets={refundableTickets} />
          </details>
        )}

        <section className="tt-card tt-handoff mt-8 p-5 tabular-nums sm:p-6">
          <div className="flex items-center gap-3">
            <ReceiptText className="h-5 w-5 text-lime" />

            <h2 className="text-xl font-bold text-white">
              {t(
                "summary.title",
              )}
            </h2>
          </div>

          <div className="mt-6 space-y-4">
            {order.items.map(
              (
                item,
                itemIndex,
              ) => {
                const tierName =
                  useEnglish
                    ? item
                        .tierName
                        .en ??
                      item
                        .tierName
                        .es
                    : item
                        .tierName
                        .es ??
                      item
                        .tierName
                        .en

                return (
                  <div
                    key={
                      item.reservationId.toString()
                    }
                    className="flex items-start justify-between gap-5 wrap-anywhere border-b border-line pb-4"
                  >
                    <div>
                      <p className="font-semibold text-white">
                        {tierName ??
                          t(
                            "unknownTier",
                          )}
                      </p>

                      <p className="mt-1 text-xs text-white/70">
                        {t(
                          "summary.quantity",
                          {
                            quantity:
                              item.quantity,
                          },
                        )}
                      </p>

                      <p className="mt-1 text-xs text-white/65">
                        {t(
                          "summary.itemNumber",
                          {
                            number:
                              itemIndex +
                              1,
                          },
                        )}
                      </p>
                    </div>

                    <p className="font-bold text-white">
                      {format.number(
                        toMajorUnits(
                          item.subtotal,
                          order.currency,
                        ),
                        {
                          style:
                            "currency",
                          currencyDisplay:
                            "code",

                          currency:
                            order.currency,
                        },
                      )}
                    </p>
                  </div>
                )
              },
            )}
          </div>

          <div className="mt-5 space-y-3 text-sm">
            <SummaryRow
              label={t(
                "summary.subtotal",
              )}
              value={money(
                order.subtotal,
              )}
            />

            {/* The ticket price above is already after any price drop:
                show the saving, don't take it off again. */}
            {order.discountTotal >
              0 && (
              <p className="-mt-1 text-xs font-semibold text-lime">
                {t(
                  "summary.priceDropSaved",
                  {
                    amount:
                      money(
                        order.discountTotal,
                      ),
                  },
                )}
              </p>
            )}

            {order.customerServiceFee >
              0 && (
              <SummaryRow
                label={t(
                  "summary.serviceFee",
                )}
                value={money(
                  order.customerServiceFee,
                )}
              />
            )}

            {order.taxTotal >
              0 && (
              <SummaryRow
                label={t(
                  "summary.tax",
                )}
                value={money(
                  order.taxTotal,
                )}
              />
            )}

            <SummaryRow
              label={t(
                "summary.orderTotal",
              )}
              value={money(
                order.total,
              )}
            />

            {tockCreditApplied >
              0 && (
              <>
                <SummaryRow
                  label={t(
                    "summary.paidWithTockCredit",
                  )}
                  value={`-${money(
                    tockCreditApplied,
                  )}`}
                />

                <SummaryRow
                  label={t(
                    "summary.paidByCard",
                  )}
                  value={money(
                    Math.max(
                      0,
                      order.total -
                        tockCreditApplied,
                    ),
                  )}
                />
              </>
            )}

            {order.refundedAmount >
              0 && (
              <SummaryRow
                label={
                  tockCreditReturned >
                  0
                    ? t(
                      "summary.refundedWithCredit",
                      {
                        credit:
                          money(
                            tockCreditReturned,
                          ),
                      },
                    )
                    : t(
                      "summary.refunded",
                    )
                }
                value={`-${money(
                  order.refundedAmount,
                )}`}
              />
            )}

            <div className="flex items-center justify-between border-t border-white/10 pt-4">
              <span className="font-bold text-white">
                {t(
                  "summary.total",
                )}
              </span>

              <span className="text-xl font-bold tabular-nums text-lime">
                {money(
                  order.total -
                    order.refundedAmount,
                )}
              </span>
            </div>
          </div>
        </section>

        {!refundableTickets.some(ticket => ticket.refundable) && (
          <section className="mt-8">
            <RefundRequestForm orderId={order._id.toString()} tickets={refundableTickets} />
          </section>
        )}
      </div>
    </main>
  )
}

function SummaryRow({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <div className="flex items-center justify-between gap-5 text-white/78">
      <span>{label}</span>

      <span className="text-right font-medium tabular-nums text-white">
        {value}
      </span>
    </div>
  )
}

function OrderStatusBadge({
  label,
}: {
  label: string
}) {
  return (
    <span className="w-fit rounded-md bg-lime/10 px-3 py-1 text-xs font-bold text-lime">
      {label}
    </span>
  )
}