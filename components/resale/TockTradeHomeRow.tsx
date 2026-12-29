// components/resale/TockTradeHomeRow.tsx
//
// Home page: "TockTrade" row with the next resale tickets of both kinds
// (TicketTock tickets and tickets from other apps), soonest first. Hidden
// when nothing is listed or TockTrade is off. Server component.

import Link from "next/link"
import {
  ArrowRight,
  CalendarDays,
  MapPin,
  Repeat,
  ShieldCheck,
  TicketIcon,
} from "lucide-react"
import {
  getFormatter,
  getTranslations,
} from "next-intl/server"

import { getTockTradeFeed } from "@/lib/commerce/tockTradeFeed"
import { RESALE_ENABLED } from "@/lib/features"
import { toMajorUnits } from "@/lib/pricing/currencyUnits"

const ROW_LIMIT = 8

export async function TockTradeHomeRow({
  locale,
}: {
  locale: string
}) {
  if (!RESALE_ENABLED) {
    return null
  }

  const [
    t,
    tOther,
    format,
  ] = await Promise.all([
    getTranslations("ResalePage"),
    getTranslations("OtherAppResale"),
    getFormatter(),
  ])

  // The home page must never fail because of this row.
  const entries =
    await getTockTradeFeed({
      locale,
      limit: ROW_LIMIT,
      unknownEvent: t("unknownEvent"),
      unknownTier: t("unknownTier"),
    }).catch(
      (error: unknown) => {
        console.error(
          "Home TockTrade row failed:",
          error,
        )

        return []
      },
    )

  if (entries.length === 0) {
    return null
  }

  return (
    <section className="mx-auto max-w-7xl px-4 pb-14 sm:px-6 sm:pb-20 lg:px-8">
      <div className="mb-7 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#45dfff]">
            <Repeat aria-hidden="true" className="h-4 w-4" />
            {t("eyebrow")}
          </p>

          <h2 className="text-2xl font-bold text-white sm:text-3xl">
            {t("home.title")}
          </h2>

          <p className="mt-2 max-w-2xl text-sm leading-6 text-white/78">
            {t("home.description")}
          </p>
        </div>

        <Link
          href="/resale"
          className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-[#c7ff1a] transition hover:text-[#d5ff52]"
        >
          {t("home.seeAll")}
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      </div>

      {/* Swipe on phones (inside the row only), a grid on bigger screens. */}
      <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
        {entries.map((entry) => {
          const isOtherApp = entry.kind === "other_app"

          return (
            <Link
              key={`${entry.kind}-${entry.id}`}
              href={`/resale#t-${entry.id}`}
              className={`group flex w-[78%] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border bg-[#111316] transition hover:-translate-y-1 hover:bg-[#15181b] sm:w-auto ${
                isOtherApp
                  ? "border-[#b46bff]/30 hover:border-[#b46bff]/60"
                  : "border-white/5 hover:border-white/15"
              }`}
            >
              <div className="relative h-36 shrink-0 overflow-hidden">
                {entry.coverPath ? (
                  <img
                    src={entry.coverPath}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center bg-gradient-to-br from-[#b46bff]/30 via-[#111316] to-[#45dfff]/15">
                    <TicketIcon aria-hidden="true" className="h-9 w-9 text-white/60" />
                  </div>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-[#111316] via-black/10 to-transparent" />

                <span
                  className={`absolute left-3 top-3 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1 truncate rounded-full px-3 py-1 text-xs font-black text-black ${
                    isOtherApp ? "bg-[#b46bff]" : "bg-[#c7ff1a]"
                  }`}
                >
                  {isOtherApp ? (
                    <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <TicketIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  )}
                  {isOtherApp
                    ? entry.platformName
                      ? tOther("market.from", { platform: entry.platformName })
                      : tOther("market.guaranteed")
                    : t("feed.badgeTicketTock")}
                </span>
              </div>

              <div className="flex flex-1 flex-col p-4">
                <p className="truncate text-[11px] font-bold uppercase tracking-[0.12em] text-[#45dfff]">
                  {entry.ticketLabel}
                </p>

                <h3 className="mt-1 line-clamp-2 text-base font-bold text-white">
                  {entry.eventName}
                </h3>

                <div className="mt-2 space-y-1 text-xs text-white/75">
                  <p className="flex items-center gap-1.5">
                    <CalendarDays aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-white/70" />
                    {format.dateTime(new Date(entry.startsAt), {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      hour: "numeric",
                      minute: "2-digit",
                      timeZone: entry.timeZone,
                    })}
                  </p>

                  <p className="flex items-center gap-1.5">
                    <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-white/70" />
                    <span className="truncate">
                      {[entry.venueName, entry.city].filter(Boolean).join(", ")}
                    </span>
                  </p>
                </div>

                <p className="mt-auto pt-3 text-lg font-black text-[#c7ff1a]">
                  {format.number(toMajorUnits(entry.buyerTotal, entry.currency), {
                    style: "currency",
                    currencyDisplay: "code",
                    currency: entry.currency,
                  })}
                </p>
              </div>
            </Link>
          )
        })}
      </div>
    </section>
  )
}
