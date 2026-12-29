// components/resale/TockTradeFilters.tsx
//
// TockTrade page: search box and quick filter chips. Plain links and a GET
// form, so they work without JavaScript and the page stays server-rendered.

import { PRIMARY_TICKETING_ENABLED } from "@/lib/features"
import Link from "next/link"
import type { ReactNode } from "react"
import {
  MapPin,
  Search,
  X,
} from "lucide-react"
import { getTranslations } from "next-intl/server"

import type { TockTradeFilter } from "@/lib/commerce/tockTradeFeed"

import type { BoardFilters } from "@/lib/commerce/boardFilters"

export interface TockTradeSearchState extends BoardFilters {
  day?: string | null
  q: string
  filter: TockTradeFilter
  city: string | null
  event: string | null
}

export function tockTradeHref(
  state: Partial<TockTradeSearchState>,
) {
  const params = new URLSearchParams()

  if (state.category) params.set("category", state.category)
  if (state.budget) params.set("budget", String(state.budget))
  if (state.sort) params.set("sort", state.sort)
  if (state.page && state.page > 1) params.set("page", String(state.page))
  if (state.day) params.set("day", state.day)
  if (state.q) params.set("q", state.q)
  if (state.filter && state.filter !== "all") params.set("filter", state.filter)
  if (state.city) params.set("city", state.city)
  if (state.event) params.set("event", state.event)

  const query = params.toString()

  return query ? `/resale?${query}#tickets` : "/resale#tickets"
}

function Chip({
  href,
  active,
  children,
}: {
  href: string
  active: boolean
  children: ReactNode
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-bold transition ${
        active
          ? "bg-[#c7ff1a] text-black shadow-[0_0_20px_rgba(199,255,26,0.25)]"
          : "border border-white/15 text-white/82 hover:border-[#45dfff]/60 hover:text-white"
      }`}
    >
      {children}
    </Link>
  )
}

export async function TockTradeFilters({
  state,
  savedCity,
}: {
  state: TockTradeSearchState
  // The visitor's city from the header's picker, when known.
  savedCity: string | null
}) {
  const t = await getTranslations("ResalePage")

  const base = {
    q: state.q,
    event: state.event,
  }

  return (
    <div className="space-y-3">
      <form
        action="/resale"
        method="get"
        role="search"
        className="flex gap-2"
      >
        {state.filter !== "all" && (
          <input type="hidden" name="filter" value={state.filter} />
        )}
        {state.city && (
          <input type="hidden" name="city" value={state.city} />
        )}
        {state.event && (
          <input type="hidden" name="event" value={state.event} />
        )}

        <label className="relative min-w-0 flex-1">
          <span className="sr-only">{t("feed.searchLabel")}</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/70"
          />
          <input
            type="search"
            name="q"
            defaultValue={state.q}
            maxLength={100}
            placeholder={t("feed.searchLabel")}
            className="h-12 w-full rounded-full border border-white/15 bg-[#111316] pl-11 pr-4 text-base text-white placeholder:text-white/70 focus:border-[#45dfff] focus:outline-none sm:text-sm"
          />
        </label>

        <button
          type="submit"
          className="inline-flex h-12 shrink-0 items-center justify-center rounded-full bg-[#45dfff] px-5 text-sm font-black text-black transition hover:-translate-y-0.5"
        >
          {t("feed.searchButton")}
        </button>
      </form>

      <div className="flex flex-wrap gap-2">
        <Chip
          href={tockTradeHref(base)}
          active={state.filter === "all" && !state.city}
        >
          {t("feed.filters.all")}
        </Chip>

        <Chip
          href={tockTradeHref({ ...base, city: state.city, filter: "week" })}
          active={state.filter === "week"}
        >
          {t("feed.filters.week")}
        </Chip>

        {PRIMARY_TICKETING_ENABLED && (
          <Chip
            href={tockTradeHref({ ...base, city: state.city, filter: "under500" })}
            active={state.filter === "under500"}
          >
            {t("feed.filters.under500")}
          </Chip>
        )}

        {(savedCity || state.city) && (
          <Chip
            href={tockTradeHref({
              ...base,
              filter: state.filter,
              // Tapping the active city chip turns it off.
              city: state.city ? null : savedCity,
            })}
            active={Boolean(state.city)}
          >
            <MapPin aria-hidden="true" className="h-4 w-4" />
            {t("feed.filters.city", { city: state.city ?? savedCity ?? "" })}
          </Chip>
        )}

        {(state.q || state.filter !== "all" || state.city || state.event) && (
          <Link
            href="/resale#tickets"
                  className="inline-flex h-10 shrink-0 items-center gap-1 rounded-full px-3 text-sm font-semibold text-white/75 underline-offset-4 hover:text-white hover:underline"
          >
            <X aria-hidden="true" className="h-4 w-4" />
            {t("feed.clear")}
          </Link>
        )}
      </div>
    </div>
  )
}
