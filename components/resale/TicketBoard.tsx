"use client"

import { EventPrint } from "./EventPrint"
import Link from "next/link"
import { ArrowRight, Heart } from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import { useState } from "react"
import { LiquidHeart, TabPill, VelocityTilt, useSavedIds } from "@/components/motion"
import styles from "./TicketBoard.module.css"

interface Ticket {
  href: string
  id: string
  own: boolean
  category: string
  title: string
  venue: string
  city: string
  section: string
  startsAt: string
  zone: string
  total: string
  currency: string
  dropping: boolean
  /** Computed on the server in the event's time zone. */
  soon?: "today" | "tomorrow" | null
}

// Saved tickets live in this browser only (localStorage).
const SAVED_KEY = "tickettock:saved-tickets"

export function TicketBoard({ tickets }: { tickets: Ticket[] }) {
  const t = useTranslations("ResalePage")
  const other = useTranslations("OtherAppResale")
  const ui = useTranslations("UiDiscovery.board")
  const format = useFormatter()
  const [saved, toggle] = useSavedIds(SAVED_KEY)
  const [view, setView] = useState<"all" | "saved">("all")
  const savedHere = tickets.filter(ticket => saved.includes(ticket.id))
  const showSaved = view === "saved" && savedHere.length > 0
  const list = showSaved ? savedHere : tickets

  return (
    <div className="py-5">
      {savedHere.length > 0 && (
        <div className="tt-handoff mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <TabPill
            label={ui("viewLabel")}
            value={showSaved ? "saved" : "all"}
            onChange={next => setView(next as "all" | "saved")}
            items={[
              { value: "all", label: ui("all"), count: tickets.length },
              { value: "saved", label: ui("saved"), count: savedHere.length, icon: <Heart aria-hidden className="size-3.5" /> },
            ]}
          />
          <p className="text-xs text-muted">{ui("savedHint")}</p>
        </div>
      )}
      <ul key={showSaved ? "saved" : "all"} className="tt-stagger grid gap-4">
        {list.map(ticket => {
          const at = new Date(ticket.startsAt)
          const timeZone = ticket.zone
          const isSaved = saved.includes(ticket.id)
          return (
            <li key={ticket.id} id={`t-${ticket.id}`} className="min-w-0 scroll-mt-32">
              <VelocityTilt max={2.5} className="rounded-[10px]">
                <Link href={ticket.href} prefetch={false} className={styles.row}>
                  <EventPrint title={ticket.title} startsAt={ticket.startsAt} className={styles.print} />
                  <time dateTime={ticket.startsAt} className={styles.when}>
                    <span className="text-xs font-extrabold uppercase sm:text-sm">
                      {format.dateTime(at, { weekday: "short", day: "numeric", month: "short", timeZone })}
                    </span>
                    <span className="tt-mono text-[clamp(1.3rem,3vw,2.5rem)] leading-tight text-lime">
                      {format.dateTime(at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone })}
                    </span>
                    {ticket.soon && <span className="tt-chip w-fit" data-tone="lime"><span aria-hidden className="tt-dot" />{ui(ticket.soon)}</span>}
                  </time>
                  <span className={styles.event}>
                    <span className="mb-1 block text-xs font-bold uppercase tracking-widest text-muted">{ticket.category}</span>
                    <span className="tt-display block text-[clamp(1.5rem,3.25vw,2.6rem)] leading-[1.15]">{ticket.title}</span>
                    <span className="mt-1 block text-sm text-muted sm:text-base">{ticket.venue} · {ticket.city}</span>
                    {ticket.own && <span className="tt-chip mt-2" data-tone="lime">{other("market.yourListing")}</span>}
                  </span>
                  <span className={styles.section}>
                    <span className="block text-white">{ticket.section}</span>
                    <span className="mt-1 block text-xs">{ui("transfer")}</span>
                  </span>
                  <span className={styles.price}>
                    <span className={styles.priceLabel}>{ui("total")}</span>
                    <span><span className="tt-stat-value">{ticket.total}</span> <span className={styles.currency}>{ticket.currency}</span></span>
                    {ticket.dropping && <span className="tt-chip mt-1 w-fit" data-tone="warning">{t("feed.priceDropping")}</span>}
                  </span>
                  <ArrowRight aria-hidden className={styles.arrow} />
                </Link>
                <span className={styles.save}>
                  <LiquidHeart saved={isSaved} label={ticket.title + " · " + ticket.section}
                    onToggle={next => toggle(ticket.id, next)} />
                </span>
              </VelocityTilt>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
