import { cache } from "react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { BadgeCheck, CalendarDays, Check, MapPin, Ticket } from "lucide-react"
import { getFormatter, getTranslations } from "next-intl/server"
import { auth } from "@/auth"
import { publicEventOffers } from "@/lib/commerce/tockTradeFeed"
import { resaleEventPath } from "@/lib/commerce/resaleEvent"
import { otherAppSalesEndAt, TRANSFER_SEND_BY_BEFORE_START_MS } from "@/lib/commerce/otherAppCutoffs"
import { toMajorUnits } from "@/lib/pricing/currencyUnits"
import { EventPrint } from "@/components/resale/EventPrint"
import { OtherAppBuyButton } from "@/components/resale/OtherAppBuyButton"
import { Handoff, ShowMore } from "@/components/motion"
import { BackLink, DetailsGroup, DetailsRow, Page } from "@/components/ui/Page"
import { ShareEvent } from "./ShareEvent"

export const dynamic = "force-dynamic"
const load = cache(publicEventOffers)
type Props = PageProps<"/resale/events/[slug]">

export async function generateMetadata({ params }: Props) {
  const [first] = await load((await params).slug)
  if (!first) return { robots: { index: false } }
  const path = resaleEventPath(first)
  const title = first.eventName + " · " + first.venueName
  const format = await getFormatter()
  const description = first.city + " · " + format.dateTime(new Date(first.startsAt), {
    dateStyle: "full", timeStyle: "short", timeZone: first.timeZone,
  })
  return { title, description, alternates: { canonical: path },
    openGraph: { title, description, url: path, images: ["/backgrounds/night-board.webp"] } }
}

export default async function EventPage({ params, searchParams }: Props) {
  const [offers, query, session, b, t, total, ui, other, format] = await Promise.all([
    load((await params).slug), searchParams, auth(), getTranslations("NightBoard"),
    getTranslations("ResaleMvp"), getTranslations("ResalePage"), getTranslations("UiDiscovery.offer"),
    getTranslations("OtherAppResale"), getFormatter(),
  ])
  const first = offers[0]
  if (!first) notFound()
  const path = resaleEventPath(first)
  const viewer = session?.user
  const selected = query.offer ? offers.find(item => item.id === query.offer) : first
  const money = (value: number) => format.number(toMajorUnits(value, first.currency), {
    style: "currency", currency: first.currency, currencyDisplay: "narrowSymbol",
  })
  const when = format.dateTime(new Date(first.startsAt), {
    dateStyle: "full", timeStyle: "short", timeZone: first.timeZone,
  })
  const short = (date: Date, zone: string) => format.dateTime(date, {
    weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone,
  })
  // Offers come sorted by total, cheapest first.
  const lowestId = offers.length > 1 && offers[0].buyerTotal < offers[1].buyerTotal ? offers[0].id : null
  const qr = selected?.deliveryMethod === "bearer_qr"
  const startsAt = selected ? new Date(selected.startsAt) : null
  const sendBy = startsAt && selected ? short(new Date(startsAt.getTime() - TRANSFER_SEND_BY_BEFORE_START_MS), selected.timeZone) : ""
  const salesClose = startsAt && selected ? short(otherAppSalesEndAt(qr ? "bearer_qr" : "platform_transfer", startsAt), selected.timeZone) : ""
  const steps = qr ? ["pay", "qr", "protect"] as const : ["pay", "send", "accept", "protect"] as const

  return (
    <Page width="wide">
      <nav className="flex flex-wrap items-center justify-between gap-x-4">
        <BackLink href="/resale#tickets" label={b("everything")} />
        <ShareEvent path={path} title={first.eventName} />
      </nav>
      {/* The receipt is second on a phone and beside everything on a computer. */}
      <div className="mt-2 grid grid-cols-1 items-start gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-[auto_1fr] lg:gap-y-10">
        <header className="relative isolate overflow-hidden rounded-[12px] border border-line bg-black">
          <EventPrint title={first.eventName} startsAt={first.startsAt} className="absolute inset-y-0 right-0 -z-20 w-full sm:w-1/2" />
          <div className="absolute inset-0 -z-10 bg-linear-to-r from-black via-black/80 to-black/40 sm:via-black sm:to-transparent" />
          <div className="max-w-2xl p-5 sm:p-8 lg:py-12">
            <h1 className="tt-display text-balance text-[clamp(2.25rem,5vw,4.5rem)] leading-[1.08] [overflow-wrap:anywhere]">{first.eventName}</h1>
            <p className="mt-4 flex items-start gap-3 font-bold"><CalendarDays aria-hidden className="mt-0.5 size-5 shrink-0 text-lime" />{when}</p>
            <p className="mt-1 pl-8 text-sm text-muted">{first.timeZone.replaceAll("_", " ")}</p>
            <p className="mt-2 flex items-start gap-3 [overflow-wrap:anywhere]"><MapPin aria-hidden className="mt-0.5 size-5 shrink-0 text-lime" />{first.venueName} · {first.city}</p>
          </div>
        </header>
        {selected && <aside id="receipt" aria-labelledby="receipt-title" className="min-w-0 scroll-mt-24 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <Handoff key={selected.id} className="tt-card p-5 sm:p-6">
            <h2 id="receipt-title" className="text-sm font-semibold text-muted">{ui("summary")}</h2>
            <p className="mt-1 text-lg font-bold leading-snug [overflow-wrap:anywhere]">{selected.ticketLabel}</p>
            <p className="mt-3 flex flex-wrap gap-1.5">
              <span className="tt-chip"><Ticket aria-hidden className="size-3.5 text-lime" />{qr ? other("market.delivery.bearer_qr") : b("transfer")}</span>
              <span className="tt-chip"><BadgeCheck aria-hidden className="size-3.5 text-lime" />{t("reviewed")}</span>
              {selected.priceDropping && <span className="tt-chip" data-tone="warning">{total("feed.priceDropping")}</span>}
            </p>
            <dl className="my-4 grid gap-2.5 border-y border-dashed border-white/30 py-4 tabular-nums">
              <div className="flex justify-between gap-4"><dt className="text-muted">{ui("ticketPrice")}</dt><dd>{money(selected.ticketPrice)}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted">{ui("serviceCharge")}</dt><dd>{money(selected.serviceFee)}</dd></div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-t border-line pt-3">
                <dt className="font-bold">{ui("total")}</dt>
                <dd className="tt-stat-value text-3xl">{money(selected.buyerTotal)} <span className="text-sm text-muted">{selected.currency}</span></dd>
                <dd className="w-full text-xs text-muted">{ui("totalNote")}</dd>
              </div>
            </dl>
            {viewer?.id === selected.sellerId
              ? <Link href="/resale/sell#my-listings" className="tt-primary w-full">{b("manage")}</Link>
              : <OtherAppBuyButton key={selected.id} listingId={selected.id} returnTo={path + "?offer=" + selected.id + "#receipt"}
                  signedIn={Boolean(viewer?.id)} ownListing={false} startsAt={selected.startsAt} timeZone={selected.timeZone} />}
            <dl className="mt-4 grid gap-2 text-sm">
              <div className="flex flex-wrap justify-between gap-x-4"><dt className="text-muted">{ui("salesClose")}</dt><dd className="tt-mono">{salesClose}</dd></div>
              {!qr && <div className="flex flex-wrap justify-between gap-x-4"><dt className="text-muted">{ui("sendBy")}</dt><dd>{ui("sendByValue", { time: sendBy })}</dd></div>}
            </dl>
            <p className="mt-3 text-sm leading-6 text-muted">{!qr && ui("refund") + " "}{ui("protect.short")}</p>
          </Handoff>
        </aside>}
        <div className="min-w-0 space-y-8">
          {/* One ticket on sale is already the receipt: nothing to choose. */}
          {(offers.length > 1 || !selected) && <section aria-labelledby="offers">
            <h2 id="offers" className="tt-display text-2xl sm:text-3xl">{selected ? ui("all") : b("choose")} <span className="tt-mono text-muted">({offers.length})</span></h2>
            <p className="mt-1 mb-4 text-sm text-muted">{ui("compare")}</p>
            {!selected && <p role="status" className="mb-4 rounded-md border border-warning/40 bg-warning/5 p-3 text-sm font-semibold text-warning">{b("gone")}</p>}
            {/* Long lists fold after 5, but never hide the selected offer. */}
            <ShowMore limit={Math.max(5, offers.findIndex(item => item.id === selected?.id) + 1)} className="tt-stagger grid gap-3">
              {offers.map(item => {
                const current = item.id === selected?.id
                return (
                  <Link key={item.id} prefetch={false} href={path + "?offer=" + item.id + "#receipt"}
                    aria-current={current || undefined}
                    className="group flex min-h-16 items-center gap-3 rounded-[10px] border border-line bg-background p-4 transition-colors hover:border-white/50 aria-[current=true]:border-lime aria-[current=true]:bg-surface">
                    <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full border border-line group-aria-[current=true]:border-lime group-aria-[current=true]:bg-lime group-aria-[current=true]:text-black">
                      {current && <Check className="size-3.5" strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold [overflow-wrap:anywhere]">{item.ticketLabel}</span>
                      <span className="mt-1 flex flex-wrap gap-1.5">
                        {item.id === lowestId && <span className="tt-chip" data-tone="lime">{ui("lowest")}</span>}
                        {item.priceDropping && <span className="tt-chip" data-tone="warning">{total("feed.priceDropping")}</span>}
                        {viewer?.id === item.sellerId && <span className="tt-chip" data-tone="lime">{ui("yours")}</span>}
                        {current && <span className="sr-only">{ui("selected")}</span>}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="tt-stat-value block text-lg">{money(item.buyerTotal)}</span>
                      <span className="block text-xs text-muted">{item.currency}</span>
                    </span>
                  </Link>
                )
              })}
            </ShowMore>
          </section>}
          {viewer?.role === "admin" && <Link className="tt-secondary" href="/dashboard/admin/tocktrade">{b("reviewOrders")}</Link>}
          {/* A warning, so it stays in view. */}
          <p className="max-w-3xl text-sm leading-6 text-muted">{t("safetyDescription")}</p>
          {selected && <DetailsGroup>
            <DetailsRow title={ui("afterTitle")}>
              <ol className="grid gap-x-8 gap-y-6 grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))]">
                {steps.map((key, index) => (
                  <li key={key}>
                    <p className="flex items-baseline gap-2 font-bold text-white">
                      <span className="tt-mono text-sm text-lime">{index + 1}</span>{ui(`${key}.title`)}
                    </p>
                    <p className="mt-1">{key === "send" ? ui("send.body", { time: sendBy }) : ui(`${key}.body`)}</p>
                  </li>
                ))}
              </ol>
            </DetailsRow>
          </DetailsGroup>}
        </div>
      </div>
    </Page>
  )
}
