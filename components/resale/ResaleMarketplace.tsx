import { resaleEventPath } from "@/lib/commerce/resaleEvent"
import { boardPage } from "@/lib/commerce/boardFilters"
import { RESALE_CATEGORIES, type ResaleCategory } from "@/lib/commerce/resaleCategories"
import { ActiveFilters, CategoryRail, PriceControls } from "./DiscoveryControls"
import { FilterFold } from "./FilterFold"
import Link from "next/link"
import Image from "next/image"
import { ArrowLeft, ArrowRight, BadgeCheck, ShieldCheck, Ticket } from "lucide-react"
import { getLocale, getTranslations } from "next-intl/server"
import { marketDate } from "@/lib/commerce/marketDate"
import { toMajorUnits } from "@/lib/pricing/currencyUnits"
import type { TockTradeFeedEntry } from "@/lib/commerce/tockTradeFeed"
import { tockTradeHref, type TockTradeSearchState } from "./TockTradeFilters"
import { BoardCalendar } from "./BoardCalendar"
import { TicketBoard } from "./TicketBoard"
import { Magnetic, TabPill } from "@/components/motion"
import { MarketDetails } from "@/components/home/MarketGuide"
import { EmptyState } from "@/components/ui/Page"

async function DateRail({ state, marks }: {
  marks?: string[]
  state: TockTradeSearchState
}) {
  const [t, locale] = await Promise.all([getTranslations("NightBoard"), getLocale()])
  const today = new Date(marketDate(new Date(), "America/Mexico_City") + "T00:00:00Z")
  const days = Array.from({ length: 4 }, (_, index) =>
    new Date(today.getTime() + index * 86400000).toISOString().slice(0, 10))
  if (state.day && !days.includes(state.day)) days.push(state.day)
  const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" })
  const base = { ...state, day: null, filter: undefined, page: undefined }
  const allHref = tockTradeHref(base)
  const weekHref = tockTradeHref({ ...base, filter: "week" })
  const active = state.day ?? (state.filter === "week" ? "week" : state.filter === "all" ? "all" : "")
  return (
    <div className="flex items-center gap-2">
      <TabPill label={t("calendar")} value={active} className="min-w-0" items={[
        { value: "all", label: t("all"), href: allHref },
        { value: "week", label: t("week"), href: weekHref },
        ...days.map(day => ({
          value: day, href: tockTradeHref({ ...base, day }),
          label: date.format(new Date(day + "T00:00:00Z")).replace(".", "").toUpperCase(),
        })),
      ]} />
      <BoardCalendar key={state.day} day={state.day} href={allHref} today={today.toISOString().slice(0, 10)} marks={marks} />
    </div>
  )
}

export async function ResaleMarketplace({ state, savedCity, entries: inventory, userId, enabled, landing = false }: {
  state: TockTradeSearchState
  savedCity: string | null
  entries: TockTradeFeedEntry[]
  userId: string | null
  landing?: boolean
  enabled: boolean
}) {
  const [t, b, ui, locale] = await Promise.all([
    getTranslations("ResaleMvp"), getTranslations("NightBoard"),
    getTranslations("UiDiscovery"), getLocale(),
  ])
  const { entries, total, pages, page } = boardPage(inventory, state)
  // Category counts honour every filter except the category itself.
  const { total: allCategories } = boardPage(inventory, { budget: state.budget })
  const counts: Partial<Record<ResaleCategory, number>> = {}
  for (const entry of inventory) {
    if (state.budget && !(entry.currency === "MXN" && entry.buyerTotal <= state.budget * 100)) continue
    const key = (entry.category ?? "other") as ResaleCategory
    if (RESALE_CATEGORIES.includes(key)) counts[key] = (counts[key] ?? 0) + 1
  }
  const narrowing = Boolean(state.category || state.budget || state.q || state.day || state.city || state.event || state.filter !== "all")
  const heading = state.q ? b("results") : state.filter === "week" ? b("week") : t("openTickets")
  const eventName = state.event ? inventory.find(entry => entry.eventId === state.event)?.eventName ?? null : null
  const formats = new Map<string, Intl.NumberFormat>()
  const money = (value: number, currency: string) => {
    const amount = toMajorUnits(value, currency)
    const minimumFractionDigits = Number.isInteger(amount) ? 0 : 2
    const key = currency + minimumFractionDigits
    let format = formats.get(key)
    if (!format) {
      format = new Intl.NumberFormat(locale, {
        style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits,
      })
      formats.set(key, format)
    }
    return format.format(amount)
  }
  const now = new Date()
  const soon = (startsAt: string, zone: string) => {
    const day = marketDate(new Date(startsAt), zone)
    if (day === marketDate(now, zone)) return "today" as const
    if (day === marketDate(new Date(now.getTime() + 86400000), zone)) return "tomorrow" as const
    return null
  }
  const from = total ? (page - 1) * 12 + 1 : 0
  const to = (page - 1) * 12 + entries.length

  const inFold = [state.sort, state.budget, state.city].filter(Boolean).length
  const count = enabled && (
    <p role="status" className="text-sm text-white/85">
      <strong className="text-white">{b("count", { count: total })}</strong> · {b("fees")}
      {pages > 1 && <span className="block text-xs">{ui("filters.showing", { from, to, total })}</span>}
    </p>
  )

  return (
    <main className="min-h-screen">
      <header className="relative isolate overflow-hidden bg-black">
        <Image src="/backgrounds/night-board.webp" alt="" fill preload sizes="100vw" unoptimized className="-z-20 object-cover object-[63%_62%]" />
        <div className="absolute inset-0 -z-10 bg-linear-to-r from-black/85 via-black/70 to-transparent sm:via-black/45" />
        <div className={`mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 ${landing ? "py-6 sm:py-9" : "py-5 sm:py-7"}`}>
          <h1 className={`tt-display max-w-3xl leading-[1.08] ${landing ? "text-[clamp(2.75rem,6vw,5.25rem)]" : "text-[clamp(2.25rem,4.5vw,3.5rem)]"}`}>{landing ? b("headline") : heading}</h1>
          {landing ? (
            <>
              <p className="mt-2 max-w-md text-base font-medium text-white sm:mt-3 sm:text-lg">{b("intro")}</p>
              {enabled && <div className="mt-5 flex flex-wrap gap-3">
                <Magnetic><Link className="tt-primary" href="/resale#tickets">{b("shop")} <ArrowRight size={18} aria-hidden /></Link></Magnetic>
                <Link className="tt-secondary bg-black/75" href="/resale/sell">{t("sell")}</Link>
              </div>}
            </>
          ) : count && <div className="mt-1.5">{count}</div>}
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <section id="tickets" aria-label={t("openTickets")} className="scroll-mt-28 lg:scroll-mt-20">
          {enabled ? (
            <>
              {landing && (
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pt-6">
                  <h2 className="tt-display text-3xl sm:text-4xl">{t("openTickets")}</h2>
                  {count}
                </div>
              )}
              <div className="grid grid-cols-1 gap-2 pt-4">
                <DateRail state={state}
                  // With a day chosen, the inventory only holds that day.
                  marks={state.day ? undefined : [...new Set(inventory.map(entry => marketDate(new Date(entry.startsAt), entry.timeZone)))]} />
                <FilterFold label={ui("filters.open")} count={inFold} rail={<CategoryRail state={state} counts={counts} total={allCategories} />}>
                  <PriceControls state={state} savedCity={savedCity} />
                </FilterFold>
              </div>
              <ActiveFilters state={state} eventName={eventName} />
              {state.budget && <p className="pt-2 text-xs text-muted">{ui("filters.budgetNote")}</p>}
              {entries.length ? (
                <TicketBoard key={tockTradeHref(state)} tickets={entries.map(entry => ({
                  href: resaleEventPath(entry) + "?offer=" + entry.id,
                  category: b(`categories.${entry.category ?? "other"}`),
                  id: entry.id, own: entry.sellerId === userId,
                  title: entry.eventName, venue: entry.venueName, city: entry.city,
                  section: entry.ticketLabel, startsAt: entry.startsAt, zone: entry.timeZone,
                  total: money(entry.buyerTotal, entry.currency), currency: entry.currency,
                  dropping: entry.priceDropping, soon: soon(entry.startsAt, entry.timeZone),
                }))} />
              ) : (
                <div className="tt-handoff py-5">
                  <EmptyState icon={Ticket} title={t(narrowing ? "emptyTitle" : "noListingsTitle")}
                    description={t(narrowing ? "emptyDescription" : "noListingsDescription")}
                    action={narrowing
                      ? <Link href="/resale#tickets" className="tt-primary">{ui("empty.reset")}</Link>
                      : <Link href="/resale/sell" className="tt-primary">{t("sell")}</Link>} />
                </div>
              )}
              {pages > 1 && (
                <nav aria-label={b("pagination", { page, pages })} className="flex items-center justify-between gap-2 border-t border-line py-5 text-sm">
                  {page > 1 ? <Link className="tt-secondary px-3" href={tockTradeHref({ ...state, page: page - 1 })}><ArrowLeft size={16} aria-hidden />{b("prev")}</Link> : <span />}
                  <span className="tt-mono text-muted">{b("pagination", { page, pages })}</span>
                  {page < pages ? <Link className="tt-secondary px-3" href={tockTradeHref({ ...state, page: page + 1 })}>{b("next")}<ArrowRight size={16} aria-hidden /></Link> : <span />}
                </nav>
              )}
            </>
          ) : (
            <div className="py-10">
              <span className="tt-chip" data-tone="warning"><span aria-hidden className="tt-dot" />{t("unavailable")}</span>
              <h2 className="tt-display mt-4 text-3xl sm:text-4xl">{t("pendingTitle")}</h2>
              <p className="mt-3 max-w-2xl text-muted">{t("pendingDescription")}</p>
            </div>
          )}
        </section>

        <section aria-label={ui("trust.label")} className="mt-6">
          <ul className="flex flex-wrap gap-2">
            {([["reviewed", BadgeCheck], ["transfer", Ticket], ["held", ShieldCheck]] as const).map(([key, Icon]) => (
              <li key={key} className="tt-chip"><Icon aria-hidden className="size-3.5 text-lime" />{ui(`trust.${key}`)}</li>
            ))}
          </ul>
          <p className="mt-4 max-w-3xl text-sm leading-6 text-muted">{t("safetyDescription")}</p>
        </section>
        <MarketDetails className="mt-6" />
        {enabled && userId && <Link className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-lime" href="/resale/other-app-tickets">{b("history")} <ArrowRight size={16} aria-hidden /></Link>}
      </div>
    </main>
  )
}
