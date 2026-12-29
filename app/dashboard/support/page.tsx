import type {
    Metadata,
} from "next"
import Link from "next/link"
import {
    ArrowRight,
    Inbox,
} from "lucide-react"
import {
    getTranslations,
} from "next-intl/server"

import {
    LocalDateTime,
} from "@/components/date/LocalDateTime"
import {
    requireRole,
} from "@/lib/auth/requireCurrentUser"
import {
    dbConnect,
} from "@/lib/dbConnect"
import { QueueFilters } from "@/components/admin/QueueFilters"
import { QueueTitle } from "@/components/admin/Queue"
import { ShowMore } from "@/components/motion"
import { EmptyState, Page, PageHeader } from "@/components/ui/Page"
import SupportTicket from "@/models/SupportTicket"
import User from "@/models/User"
import {
    SUPPORT_TICKET_STATUSES,
} from "@/types/support-ticket"

type SupportTicketStatus =
    (typeof SUPPORT_TICKET_STATUSES)[number]

const INACTIVE_SUPPORT_STATUSES:
    SupportTicketStatus[] = [
        "resolved",
        "closed",
    ]

export const dynamic =
    "force-dynamic"

interface StaffSupportPageProps {
    searchParams: Promise<{
        status?: string
    }>
}

export async function generateMetadata(): Promise<Metadata> {
    const t =
        await getTranslations(
            "StaffSupportQueue",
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

export default async function StaffSupportPage({
    searchParams,
}: StaffSupportPageProps) {
    await requireRole([
        "rep",
        "admin",
    ])

    const {
        status,
    } = await searchParams

    const selectedStatus:
        | SupportTicketStatus
        | "active" =
        status &&
            SUPPORT_TICKET_STATUSES.includes(
                status as
                SupportTicketStatus,
            )
            ? (
                status as
                SupportTicketStatus
            )
            : "active"

    await dbConnect()

    const query =
        selectedStatus ===
            "active"
            ? {
                status: {
                    $nin:
                        INACTIVE_SUPPORT_STATUSES,
                },
            }
            : {
                status:
                    selectedStatus,
            }

    const [
        tickets,
        openCount,
        unreadCount,
        t,
    ] = await Promise.all([
        SupportTicket.find(
            query,
        )
            .sort({
                staffUnread: -1,
                lastMessageAt: -1,
            })
            .lean(),

        SupportTicket.countDocuments({
            status: {
                $nin: [
                    "resolved",
                    "closed",
                ],
            },
        }),

        SupportTicket.countDocuments({
            staffUnread: true,

            status: {
                $nin: [
                    "resolved",
                    "closed",
                ],
            },
        }),

        getTranslations(
            "StaffSupportQueue",
        ),
    ])

    const userIds =
        [
            ...new Set(
                tickets.flatMap(
                    (ticket) => [
                        ticket.createdById.toString(),

                        ticket.assignedToId
                            ?.toString(),
                    ],
                ).filter(
                    (
                        value,
                    ): value is string =>
                        Boolean(value),
                ),
            ),
        ]

    const users =
        await User.find({
            _id: {
                $in:
                    userIds,
            },
        })
            .select(
                "name email role",
            )
            .lean()

    const userMap =
        new Map(
            users.map(
                (user) => [
                    user._id.toString(),
                    user,
                ],
            ),
        )

    const filters = [
        "active",
        ...SUPPORT_TICKET_STATUSES,
    ]

    const ui =
        await getTranslations(
            "UiDashboard.support",
        )

    const queue =
        await getTranslations(
            "UiAdmin.queue",
        )

    const STATUS_TONES: Record<string, string | undefined> = {
        open: "warning",
        in_progress: "lime",
        waiting_on_customer: undefined,
        waiting_on_support: "warning",
        resolved: "lime",
        closed: undefined,
    }

    const PRIORITY_TONES: Record<string, string | undefined> = {
        high: "warning",
        urgent: "danger",
    }

    const unassignedShown =
        tickets.filter(
            (ticket) =>
                !ticket.assignedToId,
        ).length

    return (
        <Page>
            <PageHeader
                title={<QueueTitle count={openCount}>{t("title")}</QueueTitle>}
                meta={(unreadCount > 0 || unassignedShown > 0) && (
                    <>
                        {unreadCount > 0 && <span className="tt-chip" data-tone="lime"><span aria-hidden className="tt-dot" />{ui("unreadCount", { count: unreadCount })}</span>}
                        {unassignedShown > 0 && <span className="tt-chip" data-tone="warning"><span aria-hidden className="tt-dot" />{ui("unassignedCount", { count: unassignedShown })}</span>}
                    </>
                )}
            />

            <QueueFilters
                label={ui("filterLabel")}
                options={filters.map((filter) => ({
                    value: filter,
                    label: t(`filters.${filter}`),
                }))}
                active={selectedStatus}
                hrefFor={(filter) =>
                    filter === "active"
                        ? "/dashboard/support"
                        : `/dashboard/support?status=${filter}`
                }
            />

            <div className="mt-6">
                {tickets.length === 0 ? (
                    <EmptyState
                        icon={Inbox}
                        title={selectedStatus === "active" ? queue("nothingWaiting") : t("empty")}
                        description={selectedStatus === "active" ? ui("emptyActive") : undefined}
                    />
                ) : (
                    <ShowMore limit={20} className="divide-y divide-line border-y border-line">
                        {tickets.map((ticket) => {
                            const creator = userMap.get(ticket.createdById.toString())
                            const assignee = ticket.assignedToId
                                ? userMap.get(ticket.assignedToId.toString())
                                : null

                            return (
                                <Link
                                    key={ticket._id.toString()}
                                    href={`/support/${ticket._id}`}
                                    className="group flex items-center justify-between gap-4 py-4 transition hover:bg-surface sm:px-3"
                                >
                                    <div className="min-w-0 [overflow-wrap:anywhere]">
                                        <div className="flex flex-wrap items-center gap-2">
                                            {ticket.staffUnread && (
                                                <span className="tt-chip" data-tone="lime">
                                                    <span aria-hidden className="tt-dot" />
                                                    {ui("unread")}
                                                </span>
                                            )}
                                            <span className="tt-chip" data-tone={STATUS_TONES[ticket.status]}>
                                                <span aria-hidden className="tt-dot" />
                                                {t(`statuses.${ticket.status}`)}
                                            </span>
                                            <span className="tt-chip" data-tone={PRIORITY_TONES[ticket.priority]}>
                                                {t(`priorities.${ticket.priority}`)}
                                            </span>
                                        </div>

                                        <h2 className="mt-2 text-lg font-bold leading-snug text-white">{ticket.subject}</h2>

                                        <p className="mt-1 text-sm leading-6 text-muted">
                                            <span className="tt-mono">{ticket.ticketNumber}</span>
                                            {" · "}
                                            {creator?.name ?? t("unknownUser")}
                                            {creator?.email && ` · ${creator.email}`}
                                            {" · "}
                                            <LocalDateTime value={ticket.lastMessageAt} />
                                            {" · "}
                                            <span className={assignee ? undefined : "text-warning"}>
                                                {assignee ? t("assignedTo", { name: assignee.name }) : t("unassigned")}
                                            </span>
                                        </p>
                                    </div>

                                    <ArrowRight aria-hidden className="size-5 shrink-0 text-lime transition group-hover:translate-x-1" />
                                </Link>
                            )
                        })}
                    </ShowMore>
                )}
            </div>
        </Page>
    )
}
