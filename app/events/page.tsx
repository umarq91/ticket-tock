import type {
  Metadata,
} from "next"
import {
  redirect,
} from "next/navigation"
import {
  getLocale,
  getTranslations,
} from "next-intl/server"

import Link from "next/link"

import Image from "next/image"
import { PulsingLogo } from "@/components/home/PulsingLogo"
import {
  EventCard,
} from "@/components/events/EventCard"
import {
  EventDirectoryFilters,
} from "@/components/events/EventDirectoryFilters"
import {
  EventDirectoryPagination,
} from "@/components/events/EventDirectoryPagination"
import {
  getPublicDirectoryEvents,
} from "@/lib/events/getPublicDirectoryEvents"
import {
  EVENT_CATEGORIES,
  type EventCategory,
} from "@/types/event"

export const dynamic =
  "force-dynamic"

interface EventsPageProps {
  searchParams: Promise<{
    q?:
    | string
    | string[]

    category?:
    | string
    | string[]

    place?:
    | string
    | string[]

    lat?:
    | string
    | string[]

    lng?:
    | string
    | string[]

    country?:
    | string
    | string[]

    page?:
    | string
    | string[]
  }>
}

function getSingleValue(
  value:
  | string
  | string[]
  | undefined,
) {
  return Array.isArray(
    value,
  )
    ? value[0] ?? ""
    : value ?? ""
}

function parseCoordinate(
  value: string,
  type:
    | "latitude"
    | "longitude",
) {
  if (!value) {
    return null
  }

  const parsed =
    Number(value)

  const minimum =
    type === "latitude"
      ? -90
      : -180

  const maximum =
    type === "latitude"
      ? 90
      : 180

  return Number.isFinite(
    parsed,
  ) &&
    parsed >= minimum &&
    parsed <= maximum
    ? parsed
    : null
}

function parseCategory(
  value: string,
): EventCategory {
  return EVENT_CATEGORIES.includes(
    value as EventCategory,
  )
    ? value as EventCategory
    : "All"
}

function buildRedirectUrl(
  values: Record<
    string,
    string
  >,
  page: number,
) {
  const parameters =
    new URLSearchParams()

  for (
    const [
      key,
      value,
    ] of Object.entries(
      values,
    )
  ) {
    if (
      value &&
      key !== "page"
    ) {
      parameters.set(
        key,
        value,
      )
    }
  }

  if (
    page > 1
  ) {
    parameters.set(
      "page",
      String(page),
    )
  }

  const search =
    parameters.toString()

  return search
    ? `/events?${search}`
    : "/events"
}

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "EventsDirectory",
    )

  return {
    title:
      t(
        "metadataTitle",
      ),

    description:
      t(
        "metadataDescription",
      ),
  }
}

export default async function EventsPage({
  searchParams,
}: EventsPageProps) {
  const [
    locale,
    t,
    rawParameters,
  ] = await Promise.all([
    getLocale(),

    getTranslations(
      "EventsDirectory",
    ),

    searchParams,
  ])

  const rawValues = {
    q:
      getSingleValue(
        rawParameters.q,
      ).trim(),

    category:
      getSingleValue(
        rawParameters.category,
      ),

    place:
      getSingleValue(
        rawParameters.place,
      ).trim(),

    lat:
      getSingleValue(
        rawParameters.lat,
      ),

    lng:
      getSingleValue(
        rawParameters.lng,
      ),

    country:
      getSingleValue(
        rawParameters.country,
      )
        .trim()
        .toUpperCase(),

    page:
      getSingleValue(
        rawParameters.page,
      ),
  }

  const category =
    parseCategory(
      rawValues.category,
    )

  const requestedPage =
    Math.max(
      1,

      Number.parseInt(
        rawValues.page,
        10,
      ) || 1,
    )

  const latitude =
    parseCoordinate(
      rawValues.lat,
      "latitude",
    )

  const longitude =
    parseCoordinate(
      rawValues.lng,
      "longitude",
    )

  const hasValidLocation =
    Boolean(
      rawValues.place,
    ) &&
    latitude !== null &&
    longitude !== null

  const result =
    await getPublicDirectoryEvents({
      locale,

      page:
        requestedPage,

      pageSize:
        12,

      query:
        rawValues.q ||
        null,

      category,

      latitude:
        hasValidLocation
          ? latitude
          : null,

      longitude:
        hasValidLocation
          ? longitude
          : null,

      countryCode:
        hasValidLocation
          ? rawValues.country ||
            null
          : null,
    })

  if (
    requestedPage >
    result.totalPages
  ) {
    redirect(
      buildRedirectUrl(
        rawValues,
        result.totalPages,
      ),
    )
  }

  const preservedParameters = {
    q:
      rawValues.q ||
      undefined,

    category:
      category !== "All"
        ? category
        : undefined,

    place:
      hasValidLocation
        ? rawValues.place
        : undefined,

    lat:
      hasValidLocation
        ? rawValues.lat
        : undefined,

    lng:
      hasValidLocation
        ? rawValues.lng
        : undefined,

    country:
      hasValidLocation
        ? rawValues.country ||
          undefined
        : undefined,
  }

  return (
    <main className="min-h-screen tt-stage text-white">
      <section className="relative mx-auto max-w-7xl overflow-hidden px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        {/* TicketTock colour slashes, like the home page */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-40 -top-24 h-24 w-[38rem] -rotate-[28deg] bg-[#c7ff1a] opacity-20 blur-[60px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 top-24 h-16 w-[30rem] -rotate-[28deg] bg-[#ff65d8] opacity-20 blur-[60px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-40 top-44 h-12 w-[22rem] -rotate-[28deg] bg-[#45dfff] opacity-15 blur-[60px]"
        />

        <div className="relative max-w-3xl">
          <p className="flex items-center gap-3 text-xs font-black uppercase tracking-[0.2em] text-[#45dfff]">
            <PulsingLogo
              size={34}
              label={t("logoLabel")}
            />
            {t(
              "eyebrow",
            )}
          </p>

          <h1 className="mt-4 text-4xl font-black leading-[1.02] tracking-[-0.045em] text-white sm:text-6xl">
            {t(
              "title",
            )}

            <span className="block text-[#c7ff1a]">
              {t(
                "titleHighlight",
              )}
            </span>
          </h1>

          <p className="mt-4 text-sm leading-6 text-white/60 sm:text-base">
            {t(
              "description",
            )}
          </p>
        </div>

        <EventDirectoryFilters
          initialQuery={
            rawValues.q
          }
          initialCategory={
            category
          }
          initialPlace={
            hasValidLocation
              ? rawValues.place
              : ""
          }
        />

        <div className="mb-6 mt-9 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-white/78">
            {hasValidLocation
              ? t(
                "resultsNear",
                {
                  count:
                    result.totalResults,

                  location:
                    rawValues.place,
                },
              )
              : t(
                "globalResults",
                {
                  count:
                    result.totalResults,
                },
              )}
          </p>

          {result.totalPages >
            1 && (
              <p className="text-xs font-semibold text-white/70">
                {t(
                  "pageStatus",
                  {
                    page:
                      result.page,

                    totalPages:
                      result.totalPages,
                  },
                )}
              </p>
            )}
        </div>

        {result.events.length >
        0 ? (
          <>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {result.events.map(
                (event) => (
                  <EventCard
                    key={
                      event.id
                    }
                    event={
                      event
                    }
                  />
                ),
              )}
            </div>

            <EventDirectoryPagination
              page={
                result.page
              }
              totalPages={
                result.totalPages
              }
              searchParams={
                preservedParameters
              }
            />
          </>
        ) : (
          <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#111316] px-6 py-16 text-center sm:py-20">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-0 h-40 w-[34rem] -translate-x-1/2 rounded-full bg-[#45dfff] opacity-10 blur-[80px]"
            />

            {/* Tock, the mascot, holding a golden ticket. */}
            <div className="relative flex justify-center">
              <Image
                src="/images/tock-golden-ticket.jpg"
                alt={t("tockAlt")}
                width={200}
                height={200}
                className="h-36 w-36 rounded-[28px] border-2 border-[#c7ff1a]/60 object-cover shadow-[0_0_40px_rgba(199,255,26,0.3)] sm:h-44 sm:w-44"
              />
            </div>

            <p className="relative mt-6 text-2xl font-black tracking-[-0.03em] text-white sm:text-3xl">
              {t.rich(
                "emptyTitleFun",
                {
                  accent: (chunks) => (
                    <span className="text-[#45dfff]">
                      {chunks}
                    </span>
                  ),
                },
              )}
            </p>

            <p className="relative mx-auto mt-3 max-w-md text-sm leading-6 text-white/82">
              {t(
                "emptyDescriptionFun",
              )}
            </p>

            <div className="relative mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/#para-promotores"
                className="inline-flex h-12 items-center justify-center rounded-full bg-gradient-to-r from-[#ff65d8] to-[#b46bff] px-6 text-sm font-black text-black shadow-[0_0_35px_rgba(255,101,216,.25)] transition hover:-translate-y-0.5"
              >
                {t(
                  "emptyProducerCta",
                )}
              </Link>

              <Link
                href="/"
                className="inline-flex h-12 items-center justify-center rounded-full border border-[#c7ff1a]/50 px-6 text-sm font-black text-[#c7ff1a] transition hover:bg-[#c7ff1a]/10"
              >
                {t(
                  "emptyHomeCta",
                )}
              </Link>
            </div>
          </div>
        )}
      </section>
    </main>
  )
}