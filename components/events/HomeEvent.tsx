// components/events/HomeEvents.tsx

"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { CategoryFilters } from "./CategoryFilters"
import { EventCard } from "./EventCard"
import type {
  EventCategory,
  TicketTockEvent,
} from "@/types/event"
import { useTranslations } from "next-intl"

interface HomeEventsProps {
  events: TicketTockEvent[]
}

export function HomeEvents({
  events,
}: HomeEventsProps) {
  const t = useTranslations("Home")

  const [selectedCategory, setSelectedCategory] =
    useState<EventCategory>("All")

  const filteredEvents =
    useMemo(() => {
      if (
        selectedCategory ===
        "All"
      ) {
        return events
      }

      return events.filter(
        (event) =>
          event.category ===
          selectedCategory,
      )
    }, [
      events,
      selectedCategory,
    ])

  return (
    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
      <div className="mb-10">
        <div className="mb-6">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-[#c7ff1a]">
            {t("exploreEyebrow")}
          </p>

          <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            {t("exploreTitle")}
          </h2>

          <p className="mt-3 max-w-2xl text-sm leading-6 text-white/78">
            {t("exploreDescription")}
          </p>
        </div>

        <CategoryFilters
          selectedCategory={selectedCategory}
          onCategoryChange={setSelectedCategory}
        />
      </div>

      <div className="mb-7 flex items-center justify-between gap-4">
        <h2 className="text-2xl font-bold text-white">
          {t("pricesDropping")}
        </h2>

        <Link
          href="/events"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#c7ff1a] transition hover:text-[#d5ff52]"
        >
          {t(
            "viewAll",
          )}

          <ArrowRight
            aria-hidden="true"
            className="h-4 w-4"
          />
        </Link>
      </div>

      {filteredEvents.length > 0 ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3">
          {filteredEvents.map((event) => (
            <EventCard
              key={event.id}
              event={event}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-16 text-center">
          <p className="font-semibold text-white">
            {t("noEvents")}
          </p>

          <p className="mt-2 text-sm text-white/75">
            {t("noEventsDescription")}
          </p>
        </div>
      )}
    </section>
  )
}