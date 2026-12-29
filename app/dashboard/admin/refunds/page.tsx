import type {
    Metadata,
} from "next"
import {
    BadgeCheck,
} from "lucide-react"
import {
    redirect,
} from "next/navigation"
import {
    getFormatter,
    getLocale,
    getTranslations,
} from "next-intl/server"

import {
    RefundReviewControls,
} from "@/components/admin/RefundReviewControls"
import { Facts, QueueItem, QueueTitle } from "@/components/admin/Queue"
import { LocalDateTime } from "@/components/date/LocalDateTime"
import { ShowMore } from "@/components/motion"
import { DetailsGroup, DetailsRow, EmptyState, Page, PageHeader } from "@/components/ui/Page"
import { refundsToReview } from "@/lib/commerce/approvedRefund"
import { refundCreditContexts } from "@/lib/pricing/tockCreditSpending"
import {
    requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
    dbConnect,
} from "@/lib/dbConnect"
import {
    toMajorUnits,
} from "@/lib/pricing/currencyUnits"
import Event from "@/models/Event"
import Order from "@/models/Order"
import User from "@/models/User"

export const dynamic =
    "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
    const t =
        await getTranslations(
            "AdminRefundsPage",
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

export default async function AdminRefundsPage() {
    const [
        currentUser,
        locale,
        t,
        format,
    ] = await Promise.all([
        requireCurrentUser(),
        getLocale(),
        getTranslations(
            "AdminRefundsPage",
        ),
        getFormatter(),
    ])
    const ui =
        await getTranslations(
            "UiDashboard.refunds",
        )

    const queue =
        await getTranslations(
            "UiAdmin.queue",
        )
    const back =
        await getTranslations(
            "DashboardBack",
        )

    if (
        currentUser.role !==
        "admin"
    ) {
        redirect(
            "/unauthorised",
        )
    }

    await dbConnect()

    const refunds =
        await refundsToReview()

    const [
        customers,
        events,
        orders,
    ] = await Promise.all([
        User.find({
            _id: {
                $in:
                    refunds.map(
                        (refund) =>
                            refund.customerId,
                    ),
            },
        })
            .select(
                "name email",
            )
            .lean(),

        Event.find({
            _id: {
                $in:
                    refunds.map(
                        (refund) =>
                            refund.eventId,
                    ),
            },
        })
            .select(
                "content startsAt timezone",
            )
            .lean(),

        Order.find({
            _id: {
                $in:
                    refunds.map(
                        (refund) =>
                            refund.orderId,
                    ),
            },
        })
            .select(
                [
                    "orderNumber",
                    "subtotal",
                    "customerServiceFee",
                    "currency",
                    "total",
                    "tockCreditApplied",
                ].join(" "),
            )
            .lean(),
    ])

    const customerMap =
        new Map(
            customers.map(
                (customer) => [
                    customer._id.toString(),
                    customer,
                ],
            ),
        )

    const eventMap =
        new Map(
            events.map(
                (event) => [
                    event._id.toString(),
                    event,
                ],
            ),
        )

    // Orders paid partly with TockCredit: the split shown before approving.
    const creditContexts =
        await refundCreditContexts(
            orders,
        )

    const orderMap =
        new Map(
            orders.map(
                (order) => [
                    order._id.toString(),
                    order,
                ],
            ),
        )

    return (
        <Page>
            <PageHeader
                back={{ href: "/dashboard", label: back("label") }}
                title={<QueueTitle count={refunds.length}>{t("title")}</QueueTitle>}
            />

            {refunds.length === 0 ? (
                <EmptyState icon={BadgeCheck} title={queue("nothingWaiting")} description={t("empty.description")} />
            ) : (
                <ShowMore limit={6} className="space-y-4">
                    {refunds.map((refund) => {
                        const customer = customerMap.get(refund.customerId.toString())
                        const event = eventMap.get(refund.eventId.toString())
                        const order = orderMap.get(refund.orderId.toString())

                        if (
                            !event ||
                            !order
                        ) {
                            return null
                        }

                        const orderCurrency =
                            order.currency

                        const eventContent =
                            locale ===
                                "pt-BR"
                                ? event.content?.pt ??
                                event.content?.es ??
                                event.content?.en
                                : locale ===
                                    "en"
                                    ? event.content?.en ??
                                    event.content?.es ??
                                    event.content?.pt
                                    : event.content?.es ??
                                    event.content?.en ??
                                    event.content?.pt

                        const normalRefundAmount =
                            refund.ticketSubtotal +
                            refund.taxAmount

                        const maximumServiceFeeRefund =
                            order.subtotal > 0
                                ? Math.round(
                                    order.customerServiceFee *
                                    (
                                        refund.ticketSubtotal /
                                        order.subtotal
                                    ),
                                )
                                : 0

                        function formatAmount(
                            amount: number,
                        ) {
                            return format.number(
                                toMajorUnits(
                                    amount,
                                    orderCurrency,
                                ),
                                {
                                    style:
                                        "currency",
                                    currencyDisplay:
                                      "code",

                                    currency:
                                        orderCurrency,
                                },
                            )
                        }

                        const failed =
                            refund.status ===
                            "failed"

                        return (
                            <QueueItem
                                key={refund._id.toString()}
                                defaultOpen={refunds.length === 1}
                                chips={
                                    <span className="tt-chip" data-tone={failed ? "danger" : "warning"}>
                                        <span aria-hidden className="tt-dot" />
                                        {ui(failed ? "failedChip" : "pendingChip")}
                                    </span>
                                }
                                title={eventContent?.title ?? t("unknownEvent")}
                                details={<>
                                    {customer?.name ?? t("unknownCustomer")} · {t("ticketCount", { count: refund.ticketIds.length })} · <LocalDateTime value={refund.requestedAt} />
                                </>}
                                amountLabel={t("normalRefund")}
                                amount={formatAmount(normalRefundAmount)}
                            >
                                {failed && (
                                    <div className="border-l-2 border-danger pl-4 text-sm leading-6 text-white/85">
                                        <p className="font-semibold text-white">
                                            {ui("failedChip")}
                                            {refund.failedAt && <> · <LocalDateTime value={refund.failedAt} /></>}
                                        </p>
                                        {refund.failureReason && <p>{ui("failedReason", { reason: refund.failureReason })}</p>}
                                        <p className="mt-1">{ui("failedHint")}</p>
                                    </div>
                                )}

                                <div className="text-sm leading-6">
                                    <h3 className="font-bold text-white">{t("customerReason")}</h3>
                                    <p className="mt-1 whitespace-pre-line text-white/85">{refund.reason || t("noReason")}</p>
                                </div>

                                <Facts items={[
                                    { label: ui("order"), value: <span className="tt-mono">{order.orderNumber}</span> },
                                    { label: ui("customerEmail"), value: customer?.email ?? t("unknownEmail") },
                                ]} />

                                <RefundReviewControls
                                    retry={
                                        failed
                                            ? {
                                                includeServiceFee: refund.includeServiceFee,
                                                reviewNote: refund.reviewNote ?? "",
                                            }
                                            : null
                                    }
                                    refundId={refund._id.toString()}
                                    currency={order.currency}
                                    normalRefundAmount={normalRefundAmount}
                                    maximumServiceFeeRefund={maximumServiceFeeRefund}
                                    tockCredit={creditContexts.get(order._id.toString()) ?? null}
                                />
                            </QueueItem>
                        )
                    })}
                </ShowMore>
            )}

            <DetailsGroup className="mt-10">
                <DetailsRow title={ui("howTitle")}>{ui("oldestFirst")}</DetailsRow>
            </DetailsGroup>
        </Page>
    )
}
