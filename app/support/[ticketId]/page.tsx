import type {
  Metadata,
} from "next"
import {
  Info,
} from "lucide-react"
import {
  Types,
} from "mongoose"
import {
  notFound,
  redirect,
} from "next/navigation"
import {
  getTranslations,
} from "next-intl/server"

import {
  LocalDateTime,
} from "@/components/date/LocalDateTime"
import {
  SupportConversation,
} from "@/components/support/SupportConversation"
import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
  dbConnect,
} from "@/lib/dbConnect"
import SupportMessage from "@/models/SupportMessage"
import SupportTicket from "@/models/SupportTicket"
import User from "@/models/User"
import { StaffSupportTicketControls } from "@/components/support/StaffSupportTicketControls"
import { Page, PageHeader } from "@/components/ui/Page"

import { supportStatusTone } from "../supportStatus"

export const dynamic =
  "force-dynamic"

interface SupportTicketPageProps {
  params: Promise<{
    ticketId: string
  }>
}

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "SupportTicketDetails",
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

export default async function SupportTicketPage({
  params,
}: SupportTicketPageProps) {
  const [
    {
      ticketId,
    },
    user,
    t,
  ] = await Promise.all([
    params,
    requireCurrentUser(),
    getTranslations(
      "SupportTicketDetails",
    ),
  ])
  const ui = await getTranslations("UiAccount.support")

  if (
    !Types.ObjectId.isValid(
      ticketId,
    )
  ) {
    notFound()
  }

  await dbConnect()

  const ticket =
    await SupportTicket.findById(
      ticketId,
    ).lean()

  if (!ticket) {
    notFound()
  }

  const staff =
    user.role === "rep" ||
    user.role === "admin"

  const ownsTicket =
    ticket.createdById.toString() ===
    user.id

  if (
    !staff &&
    !ownsTicket
  ) {
    redirect(
      "/unauthorised",
    )
  }

  const messageQuery:
    Record<string, unknown> = {
    ticketId:
      ticket._id,
  }

  if (!staff) {
    messageQuery.internalNote =
      false
  }

  const messages =
    await SupportMessage.find(
      messageQuery,
    )
      .sort({
        createdAt: 1,
      })
      .lean()

  const authorIds =
    [
      ...new Set(
        messages.map(
          (message) =>
            message.authorId.toString(),
        ),
      ),
    ]

  const authors =
    await User.find({
      _id: {
        $in:
          authorIds,
      },
    })
      .select(
        "name role",
      )
      .lean()

  const authorMap =
    new Map(
      authors.map(
        (author) => [
          author._id.toString(),
          author,
        ],
      ),
    )

  const assignees =
    staff
      ? await User.find({
        role: {
          $in: [
            "rep",
            "admin",
          ],
        },

        accountStatus:
          "active",
      })
        .select(
          "name role",
        )
        .sort({
          name: 1,
        })
        .lean()
      : []

  await SupportTicket.updateOne(
    {
      _id:
        ticket._id,
    },

    staff
      ? {
        $set: {
          staffUnread:
            false,
        },
      }
      : {
        $set: {
          customerUnread:
            false,
        },
      },
  )

  const backHref =
    staff
      ? "/dashboard/support"
      : "/support"

  const raised =
    ticket.priority === "urgent" ||
    ticket.priority === "high"

  return (
    <Page>
      <PageHeader
        back={{ href: backHref, label: t("back") }}
        title={<span className="wrap-anywhere">{ticket.subject}</span>}
        description={<>
          <span className="tt-mono text-sm">{ticket.ticketNumber}</span>
          {" · "}
          {t(`categories.${ticket.category}`)}
          {" · "}
          {t("opened")}{" "}
          <LocalDateTime value={ticket.createdAt} />
        </>}
        meta={<>
          <span className="tt-chip" data-tone={supportStatusTone(ticket.status)}>
            <span aria-hidden className="tt-dot" data-live={ticket.status === "waiting_on_customer"} />
            {t(`statuses.${ticket.status}`)}
          </span>
          {raised && (
            <span className="tt-chip" data-tone="warning">{t(`priorities.${ticket.priority}`)}</span>
          )}
          {staff && ticket.staffUnread && (
            <span className="tt-chip" data-tone="lime">{t("unread")}</span>
          )}
        </>}
      />

      {!staff && ticket.status !== "closed" && ui.has(`statusHint.${ticket.status}`) && (
        <p
          className={`mb-8 flex gap-2 rounded-[10px] border px-4 py-3 text-sm leading-6 ${ticket.status === "waiting_on_customer" ? "border-warning/30 bg-warning/5 text-warning" : "border-line text-muted"}`}
        >
          <Info aria-hidden className="mt-1 h-4 w-4 shrink-0" />
          {ui(`statusHint.${ticket.status}`)}
        </p>
      )}

      {staff && (
        <div className="mb-8">
          <StaffSupportTicketControls
            ticketId={
              ticket._id.toString()
            }
            initialStatus={
              ticket.status
            }
            initialPriority={
              ticket.priority
            }
            initialAssignedToId={
              ticket.assignedToId
                ?.toString() ??
              null
            }
            assignees={assignees.map(
              (assignee) => ({
                id:
                  assignee._id.toString(),

                name:
                  assignee.name,

                role:
                  assignee.role,
              }),
            )}
          />
        </div>
      )}

      <section>
        <SupportConversation
          ticketId={
            ticket._id.toString()
          }
          staff={
            staff
          }
          closed={
            ticket.status ===
            "closed"
          }
          messages={messages.map(
            (message) => {
              const author =
                authorMap.get(
                  message.authorId.toString(),
                )

              return {
                id:
                  message._id.toString(),

                authorName:
                  author?.name ??
                  t(
                    "unknownUser",
                  ),

                authorRole:
                  message.authorRole,

                body:
                  message.body,

                internalNote:
                  message.internalNote,

                createdAt:
                  message.createdAt.toISOString(),
              }
            },
          )}
        />
      </section>
    </Page>
  )
}