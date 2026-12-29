import Link from "next/link"
import { getFormatter, getTranslations } from "next-intl/server"
import { LayoutGrid, MapPin, X } from "lucide-react"
import { RESALE_CATEGORIES, type ResaleCategory } from "@/lib/commerce/resaleCategories"
import { TabPill } from "@/components/motion"
import { tockTradeHref, type TockTradeSearchState } from "./TockTradeFilters"

const prints = { concerts: 0, sports: 5, nightlife: 6, theater: 4, festivals: 7, comedy: 2, family: 3, other: 1 }

function CategoryPrint({ category }: { category: ResaleCategory }) {
  const index = prints[category]
  return (
    <span aria-hidden className="tt-event-print h-6 w-9 rounded-[3px]"
      style={{ backgroundImage: index >= 4 ? "url('/backgrounds/category-prints.webp')" : undefined,
        backgroundPosition: ["0% 0%", "100% 0%", "0% 100%", "100% 100%"][index % 4] }} />
  )
}

/**
 * Category tabs with a gliding pill. Each tab keeps its artwork next to its
 * label, and shows how many tickets it holds with the other filters applied.
 * Empty categories are left out (unless selected) so the rail stays short.
 */
export async function CategoryRail({ state, counts, total }: {
  state: TockTradeSearchState
  counts: Partial<Record<ResaleCategory, number>>
  total: number
}) {
  const t = await getTranslations("NightBoard")
  const base = { ...state, page: undefined }
  const shown = RESALE_CATEGORIES.filter(category => (counts[category] ?? 0) > 0 || state.category === category)
  return (
    <TabPill
      label={t("genres")}
      value={state.category ?? "all"}
      items={[
        { value: "all", label: t("everything"), count: total, href: tockTradeHref({ ...base, category: undefined }),
          icon: <LayoutGrid aria-hidden className="size-4" /> },
        ...shown.map(category => ({
          value: category, label: t(`categories.${category}`), count: counts[category] ?? 0,
          href: tockTradeHref({ ...base, category }), icon: <CategoryPrint category={category} />,
        })),
      ]}
    />
  )
}

/** Sort, budget and the visitor's city. Plain links: no "Apply". */
export async function PriceControls({ state, savedCity }: { state: TockTradeSearchState, savedCity: string | null }) {
  const [t, ui, feed, format] = await Promise.all([
    getTranslations("NightBoard"), getTranslations("UiDiscovery.filters"), getTranslations("ResalePage.feed"), getFormatter(),
  ])
  const base = { ...state, page: undefined }
  const price = (value: number) => format.number(value, { style: "currency", currency: "MXN", currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 })
  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
      <TabPill label={ui("sortLabel")} value={state.sort ?? "soon"} items={[
        { value: "soon", label: t("soon"), href: tockTradeHref({ ...base, sort: undefined }) },
        { value: "low", label: t("low"), href: tockTradeHref({ ...base, sort: "low" }) },
        { value: "high", label: t("high"), href: tockTradeHref({ ...base, sort: "high" }) },
      ]} />
      <TabPill label={ui("budgetLabel")} value={String(state.budget ?? "any")} items={[
        { value: "any", label: ui("anyPrice"), href: tockTradeHref({ ...base, budget: undefined }) },
        ...[500, 1000, 2000, 5000].map(value => ({
          value: String(value), label: ui("upTo", { price: price(value) }), href: tockTradeHref({ ...base, budget: value }),
        })),
      ]} />
      {(savedCity || state.city) && (
        <Link prefetch={false}
          className="inline-flex min-h-12 items-center gap-2 rounded-full border border-line px-4 text-sm font-bold hover:border-white/50 hover:text-lime aria-[current=true]:border-lime aria-[current=true]:text-lime"
          aria-current={state.city ? "true" : undefined}
          href={tockTradeHref({ ...base, city: state.city ? null : savedCity })}>
          <MapPin size={16} aria-hidden className="text-lime" />{state.city || savedCity}
          {state.city && <X size={16} aria-label={feed("clear")} />}
        </Link>
      )}
    </div>
  )
}

/** Every filter in use as a removable chip, plus "Clear all". */
export async function ActiveFilters({ state, eventName }: { state: TockTradeSearchState, eventName: string | null }) {
  const [t, ui, feed, format] = await Promise.all([
    getTranslations("NightBoard"), getTranslations("UiDiscovery.filters"), getTranslations("ResalePage.feed"), getFormatter(),
  ])
  const base = { ...state, page: undefined }
  const chips: { key: string, label: string, href: string }[] = []
  if (state.q) chips.push({ key: "q", label: ui("query", { q: state.q }), href: tockTradeHref({ ...base, q: "" }) })
  if (state.category) chips.push({ key: "category", label: t(`categories.${state.category}`), href: tockTradeHref({ ...base, category: undefined }) })
  if (state.day) chips.push({ key: "day", label: format.dateTime(new Date(state.day + "T00:00:00Z"), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }), href: tockTradeHref({ ...base, day: null }) })
  if (state.filter === "week") chips.push({ key: "week", label: t("week"), href: tockTradeHref({ ...base, filter: "all" }) })
  if (state.filter === "under500") chips.push({ key: "under500", label: feed("filters.under500"), href: tockTradeHref({ ...base, filter: "all" }) })
  if (state.budget) chips.push({ key: "budget", label: ui("upTo", { price: format.number(state.budget, { style: "currency", currency: "MXN", currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 }) }), href: tockTradeHref({ ...base, budget: undefined }) })
  if (state.sort) chips.push({ key: "sort", label: t(state.sort), href: tockTradeHref({ ...base, sort: undefined }) })
  if (state.city) chips.push({ key: "city", label: state.city, href: tockTradeHref({ ...base, city: null }) })
  if (state.event) chips.push({ key: "event", label: eventName ? feed("eventFilter", { event: eventName }) : feed("eventFilterUnnamed"), href: tockTradeHref({ ...base, event: null }) })
  if (!chips.length) return null
  return (
    <div className="tt-handoff flex flex-wrap items-center gap-2 pt-3">
      <span className="sr-only">{ui("active")}</span>
      <ul className="flex flex-wrap gap-2">
        {chips.map(chip => (
          <li key={chip.key}>
            <Link href={chip.href} prefetch={false} aria-label={ui("remove", { label: chip.label })}
              className="tt-chip min-h-11 max-w-[18rem] gap-1.5 hover:border-white/50 hover:text-white" data-tone="lime">
              <span className="truncate">{chip.label}</span>
              <X aria-hidden className="size-3.5 shrink-0" />
            </Link>
          </li>
        ))}
      </ul>
      {chips.length > 1 && (
        <Link href="/resale#tickets" prefetch={false} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-muted hover:text-white">
          {ui("clearAll")}
        </Link>
      )}
    </div>
  )
}
