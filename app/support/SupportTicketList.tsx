import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { useTranslations } from "next-intl"

import { LocalDateTime } from "@/components/date/LocalDateTime"
import { ShowMore } from "@/components/motion"

import { supportStatusTone } from "./supportStatus"

export interface SupportTicketRow {
  id: string
  number: string
  subject: string
  status: string
  category: string
  lastMessageAt: string
  unread: boolean
}

/** A customer's support tickets as scannable cards, in the order given. */
export function SupportTicketList({ tickets }: { tickets: SupportTicketRow[] }) {
  const t = useTranslations("SupportTickets")
  const categories = useTranslations("CreateSupportTicket.categories")

  return (
    <ShowMore as="ul" limit={6} className="grid gap-3">
      {tickets.map(ticket => (
        <li key={ticket.id}>
          <Link
            href={`/support/${ticket.id}`}
            className="tt-card tt-card-hover group flex items-center gap-4 p-4 sm:p-5"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="tt-chip" data-tone={supportStatusTone(ticket.status)}>
                  <span aria-hidden className="tt-dot" data-live={ticket.status === "waiting_on_customer"} />
                  {t(`statuses.${ticket.status}`)}
                </span>
                {ticket.unread && (
                  <span className="tt-chip" data-tone="lime">{t("unread")}</span>
                )}
                <span className="tt-mono ml-auto text-xs text-muted">{ticket.number}</span>
              </div>
              <h2 className="mt-3 wrap-anywhere text-lg font-bold leading-snug text-white">{ticket.subject}</h2>
              <p className="mt-1.5 text-xs text-muted">
                {categories(ticket.category)}
                {" · "}
                {t("lastActivity")}{" "}
                <LocalDateTime value={ticket.lastMessageAt} />
              </p>
            </div>
            <ArrowRight aria-hidden className="h-5 w-5 shrink-0 text-lime motion-safe:transition-transform motion-safe:group-hover:translate-x-1" />
          </Link>
        </li>
      ))}
    </ShowMore>
  )
}
