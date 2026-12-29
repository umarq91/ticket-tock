import type {
  Metadata,
} from "next"
import Link from "next/link"
import {
  notFound,
} from "next/navigation"
import {
  cookies,
} from "next/headers"
import Image from "next/image"
import {
  ShieldCheck,
  ShoppingBag,
  Ticket,
  TicketIcon,
} from "lucide-react"
import {
  getLocale,
  getTranslations,
} from "next-intl/server"

import {
  auth,
} from "@/auth"
import {
  TockTradeFilters,
  tockTradeHref,
  type TockTradeSearchState,
} from "@/components/resale/TockTradeFilters"
import {
  TockTradeListingCard,
} from "@/components/resale/TockTradeListingCard"
import {
  getTockTradeFeed, getMarketInventory,
  parseTockTradeFilter,
} from "@/lib/commerce/tockTradeFeed"
import {
  EXTERNAL_RESALE_ENABLED,
  RESALE_ENABLED,
  PRIMARY_TICKETING_ENABLED,
} from "@/lib/features"

import { parseBoardFilters } from "@/lib/commerce/boardFilters"
import { parseMarketDate } from "@/lib/commerce/marketDate"
import { ResaleMarketplace } from "@/components/resale/ResaleMarketplace"


// Same cookie as app/api/location: the city picked in (or detected for) the
// header's city picker.
const LOCATION_COOKIE =
  "tickettock_location"

export async function generateMetadata(): Promise<Metadata> {
  if (!PRIMARY_TICKETING_ENABLED) {
    const t = await getTranslations("ResaleMvp")
    return { title: t("market"), description: t("metaDescription") }
  }
  const t =
    await getTranslations(
      "ResalePage",
    )

  return {
    title:
      t("metadata.title"),

    description:
      t(
        "metadata.description",
      ),
  }
}

function firstParam(
  value:
    | string
    | string[]
    | undefined,
) {
  const first =
    Array.isArray(value)
      ? value[0]
      : value

  return first?.trim().slice(0, 100) ?? ""
}

async function readSavedCity() {
  const cookieStore =
    await cookies()

  const raw =
    cookieStore.get(
      LOCATION_COOKIE,
    )?.value

  if (!raw) {
    return null
  }

  try {
    const location =
      JSON.parse(
        decodeURIComponent(raw),
      ) as {
        city?: unknown
      }

    return typeof location.city ===
      "string" &&
      location.city.trim()
      ? location.city.trim()
      : null
  } catch {
    return null
  }
}


export async function renderMarket({
  searchParams,
  landing = false,
}: {
  landing?: boolean
  searchParams: Promise<{
    [key: string]:
      | string
      | string[]
      | undefined
  }>
}) {
  if (!RESALE_ENABLED && PRIMARY_TICKETING_ENABLED) {
    notFound()
  }

  const params =
    await searchParams

  const state: TockTradeSearchState = {
    ...(!PRIMARY_TICKETING_ENABLED && parseBoardFilters(key => firstParam(params[key]))),
    day: PRIMARY_TICKETING_ENABLED ? null : parseMarketDate(firstParam(params.day)),
    q:
      firstParam(params.q),

    filter:
      parseTockTradeFilter(
        firstParam(params.filter),
      ),

    city:
      firstParam(params.city) ||
      null,

    event:
      firstParam(params.event) ||
      null,
  }

  if (!PRIMARY_TICKETING_ENABLED && !EXTERNAL_RESALE_ENABLED) {
    return <ResaleMarketplace landing={landing} state={state} savedCity={null} entries={[]} userId={null} enabled={false} />
  }

  const [
    session,
    t,
    tOther,
    locale,
    savedCity,
  ] = await Promise.all([
    auth(),

    getTranslations(
      "ResalePage",
    ),

    getTranslations(
      "OtherAppResale",
    ),

    getLocale(),

    readSavedCity(),
  ])

  const userId =
    session?.user?.id ??
    null

  // Both kinds together, soonest event first. Each card keeps its own buy
  // flow (see TockTradeListingCard).
  const entries =
    (PRIMARY_TICKETING_ENABLED || EXTERNAL_RESALE_ENABLED) ? await (PRIMARY_TICKETING_ENABLED ? getTockTradeFeed : getMarketInventory)({
      locale,
      day: state.day,
      q: state.q,
      filter: state.filter,
      city: state.city,
      eventId: state.event,
      limit: 100,
      unknownEvent:
        t("unknownEvent"),
      unknownTier:
        t("unknownTier"),
    }) : []

  if (!PRIMARY_TICKETING_ENABLED) {
    return (
      <ResaleMarketplace landing={landing}
        state={state}
        savedCity={savedCity}
        entries={entries.filter(entry => entry.kind === "other_app" && entry.deliveryMethod === "platform_transfer")}
        userId={userId}
        enabled={EXTERNAL_RESALE_ENABLED}
      />
    )
  }

  const filtering =
    Boolean(
      state.q ||
      state.filter !== "all" ||
      state.city ||
      state.event,
    )

  // With no filters and nothing listed at all, the friendly "be the first"
  // card replaces the list.
  const nothingListed =
    entries.length === 0 &&
    !filtering

  const eventName =
    state.event
      ? entries.find(
        (entry) =>
          entry.eventId ===
          state.event,
      )?.eventName ?? null
      : null

  return (
    <main className="min-h-[calc(100vh-4rem)] tt-stage">
      <div className="relative mx-auto max-w-7xl overflow-hidden px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        {/* TicketTock colour streaks: light blue and neon yellow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-40 -top-24 h-24 w-[38rem] -rotate-[28deg] bg-[#c7ff1a] opacity-20 blur-[60px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 top-28 h-14 w-[28rem] -rotate-[28deg] bg-[#45dfff] opacity-20 blur-[60px]"
        />

        <p className="relative flex items-center gap-2 text-xs font-black uppercase tracking-[0.2em] text-[#45dfff]">
          <ShoppingBag className="h-4 w-4" />
          {t("eyebrow")}
        </p>

        <div className="relative mt-4 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div>
            <h1 className="text-4xl font-black leading-[1.02] tracking-[-0.045em] text-white sm:text-6xl">
              {t("title")}

              <span className="block bg-gradient-to-r from-[#45dfff] to-[#c7ff1a] bg-clip-text text-transparent">
                {t("titleHighlight")}
              </span>
            </h1>

            <p className="mt-4 max-w-2xl text-sm leading-6 text-white/80 sm:text-base">
              {t(
                "description",
              )}
            </p>
          </div>

          <div className="flex shrink-0 flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row">
            <Link
              href="/tickets"
              className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-[#ff65d8] px-6 text-sm font-black text-black shadow-[0_0_35px_rgba(255,101,216,.35)] transition hover:-translate-y-0.5 hover:bg-[#ff85e1]"
            >
              <TicketIcon className="h-4 w-4" />

              {t(
                "sellCta",
              )}
            </Link>

            {EXTERNAL_RESALE_ENABLED &&
              userId && (
                <Link
                  href="/resale/other-app-tickets"
                  className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full border border-[#45dfff]/60 px-6 text-sm font-bold text-[#45dfff] transition hover:bg-[#45dfff]/10"
                >
                  <Ticket className="h-4 w-4" />
                  {tOther("market.myTickets")}
                </Link>
              )}
          </div>
        </div>

        {/* How TockTrade works, for both kinds of tickets */}
        <section className="relative mt-10 grid gap-4 md:grid-cols-3">
          {(
            [
              ["list", "#45dfff", "1"],
              ["fair", "#ff65d8", "2"],
              ["swap", "#c7ff1a", "3"],
            ] as const
          ).map(
            ([key, color, step]) => (
              <div
                key={key}
                className="rounded-3xl border bg-[#111316] p-5"
                style={{
                  borderColor: `${color}40`,
                }}
              >
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-full text-sm font-black text-black"
                  style={{
                    backgroundColor: color,
                    boxShadow: `0 0 20px ${color}55`,
                  }}
                >
                  {step}
                </span>

                <p className="mt-4 font-black text-white">
                  {t(`how.${key}.title`)}
                </p>

                <p className="mt-1.5 text-sm leading-6 text-white/82">
                  {t(`how.${key}.description`)}
                </p>
              </div>
            ),
          )}
        </section>

        {nothingListed ? (
          <section className="relative mt-10 overflow-hidden rounded-3xl border border-white/10 bg-[#111316] px-6 py-16 text-center">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-0 h-40 w-[34rem] -translate-x-1/2 rounded-full bg-[#45dfff] opacity-10 blur-[80px]"
            />

            {/* Tock, the mascot, holding a golden ticket. */}
            <div className="relative flex justify-center">
              <Image
                src="/images/tock-golden-ticket.jpg"
                alt={t("empty.tockAlt")}
                width={200}
                height={200}
                className="h-40 w-40 rounded-[28px] border-2 border-[#c7ff1a]/60 object-cover shadow-[0_0_40px_rgba(199,255,26,0.3)] sm:h-48 sm:w-48"
              />
            </div>

            <h2 className="relative mt-6 text-2xl font-black tracking-[-0.03em] text-white sm:text-3xl">
              {t.rich(
                "empty.titleFun",
                {
                  accent: (chunks) => (
                    <span className="text-[#45dfff]">
                      {chunks}
                    </span>
                  ),
                },
              )}
            </h2>

            <p className="relative mx-auto mt-3 max-w-lg text-sm leading-6 text-white/82">
              {t(
                "empty.descriptionFun",
              )}
            </p>

            <div className="relative mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/events"
                className="inline-flex h-12 items-center justify-center rounded-full bg-[#c7ff1a] px-6 text-sm font-black text-black shadow-[0_0_28px_rgba(199,255,26,0.3)] transition hover:-translate-y-0.5"
              >
                {t(
                  "empty.action",
                )}
              </Link>

              <Link
                href="/tickets"
                className="inline-flex h-12 items-center justify-center rounded-full bg-[#ff65d8] px-6 text-sm font-black text-black shadow-[0_0_28px_rgba(255,101,216,0.35)] transition hover:-translate-y-0.5 hover:bg-[#ff85e1]"
              >
                {t(
                  "sellCta",
                )}
              </Link>
            </div>
          </section>
        ) : (
          <section
            id="tickets"
            className="relative mt-10 scroll-mt-24"
          >
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 className="text-3xl font-black tracking-[-0.03em] text-white">
                {t("feed.heading")}
              </h2>

              <p className="text-sm font-semibold text-white/75">
                {t("feed.count", {
                  count:
                    entries.length,
                })}
              </p>
            </div>

            <div className="mt-5">
              <TockTradeFilters
                state={state}
                savedCity={savedCity}
              />
            </div>

            {state.event && (
              <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-[#45dfff]/30 bg-[#45dfff]/[0.06] px-4 py-3 text-sm text-white/82">
                <span>
                  {eventName
                    ? t("feed.eventFilter", {
                      event: eventName,
                    })
                    : t("feed.eventFilterUnnamed")}
                </span>

                <Link
                  href={tockTradeHref({
                    ...state,
                    event: null,
                  })}
                  className="font-bold text-[#45dfff] underline-offset-4 hover:underline"
                >
                  {t("feed.showAll")}
                </Link>
              </p>
            )}

            {entries.length === 0 ? (
              <div className="mt-6 rounded-3xl border border-white/10 bg-[#111316] px-6 py-10 text-center">
                <p className="font-bold text-white">
                  {t("feed.noMatches")}
                </p>

                <p className="mt-2 text-sm text-white/78">
                  {t("feed.noMatchesDescription")}
                </p>

                <Link
                  href="/resale#tickets"
                  className="mt-5 inline-flex h-11 items-center justify-center rounded-full bg-[#c7ff1a] px-6 text-sm font-black text-black transition hover:-translate-y-0.5"
                >
                  {t("feed.clear")}
                </Link>
              </div>
            ) : (
              <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {entries.map(
                  (entry) => (
                    <TockTradeListingCard
                      key={`${entry.kind}-${entry.id}`}
                      entry={entry}
                      userId={userId}
                    />
                  ),
                )}
              </div>
            )}
          </section>
        )}

        <section className="relative mt-10 flex gap-4 rounded-3xl border border-[#45dfff]/25 bg-[#45dfff]/[0.06] p-5 sm:p-6">
          <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-[#45dfff]" />

          <div>
            <h2 className="font-bold text-white">
              {/* With tickets from other apps on sale, "only buy
                  TicketTock tickets" is no longer the whole story. */}
              {EXTERNAL_RESALE_ENABLED
                ? tOther("safetyTitle")
                : t(
                  "safety.title",
                )}
            </h2>

            <p className="mt-2 max-w-3xl text-sm leading-6 text-white/80">
              {EXTERNAL_RESALE_ENABLED
                ? tOther("safetyDescription")
                : t(
                  "safety.description",
                )}
            </p>
          </div>
        </section>
      </div>
    </main>
  )
}
