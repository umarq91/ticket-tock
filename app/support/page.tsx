import type { Metadata } from "next"
import Link from "next/link"
import { LifeBuoy } from "lucide-react"
import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"

import { EmptyState, Page, PageHeader } from "@/components/ui/Page"
import { requireCurrentUser } from "@/lib/auth/requireCurrentUser"
import { dbConnect } from "@/lib/dbConnect"
import SupportTicket from "@/models/SupportTicket"

import { SupportHelp } from "./SupportHelp"
import { type SupportTicketRow, SupportTicketList } from "./SupportTicketList"
import { CLOSED_SUPPORT_STATUSES } from "./supportStatus"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("SupportTickets")

  return {
    title: t("metadata.title"),
    description: t("metadata.description"),
    robots: { index: false, follow: false },
  }
}

export default async function SupportTicketsPage() {
  const user = await requireCurrentUser()

  if (user.role === "rep" || user.role === "admin") {
    redirect("/dashboard/support")
  }

  await dbConnect()

  const [tickets, t, ui] = await Promise.all([
    SupportTicket.find({ createdById: user.id })
      .sort({ lastMessageAt: -1 })
      .lean(),
    getTranslations("SupportTickets"),
    getTranslations("UiAccount.support"),
  ])

  const rows: SupportTicketRow[] = tickets.map(ticket => ({
    id: ticket._id.toString(),
    number: ticket.ticketNumber,
    subject: ticket.subject,
    status: ticket.status,
    category: ticket.category,
    lastMessageAt: new Date(ticket.lastMessageAt).toISOString(),
    unread: Boolean(ticket.customerUnread),
  }))

  // What needs the customer first: a question for them, then a new reply.
  // A finished ticket stays in view until its last reply has been read.
  const rank = (row: SupportTicketRow) => row.status === "waiting_on_customer" ? 0 : row.unread ? 1 : 2
  const current = rows
    .filter(row => row.unread || !CLOSED_SUPPORT_STATUSES.has(row.status))
    .sort((a, b) => rank(a) - rank(b))
  const closed = rows.filter(row => !current.includes(row))

  const contact = <Link href="/support/new" className="tt-primary">{t("newTicket")}</Link>

  return (
    <Page>
      <PageHeader title={t("title")} action={current.length > 0 && contact} />

      {current.length > 0 ? (
        <SupportTicketList tickets={current} />
      ) : (
        <EmptyState
          icon={LifeBuoy}
          title={rows.length > 0 ? ui("noActiveTitle") : t("empty.title")}
          description={rows.length > 0 ? ui("noActiveDescription") : t("empty.description")}
          action={contact}
        />
      )}

      <SupportHelp closed={closed} />
    </Page>
  )
}
