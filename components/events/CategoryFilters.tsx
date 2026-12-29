// components/events/CategoryFilters.tsx

"use client"

import {
  useTranslations,
} from "next-intl"

import {
  EVENT_CATEGORIES,
  type EventCategory,
} from "@/types/event"
import { CATEGORY_STYLE } from "@/lib/events/categoryStyle"


interface CategoryFiltersProps {
  selectedCategory:
    EventCategory

  onCategoryChange: (
    category:
      EventCategory,
  ) => void
}

export function CategoryFilters({
  selectedCategory,
  onCategoryChange,
}: CategoryFiltersProps) {
  const t =
    useTranslations(
      "EventCategories",
    )

  const eventT =
    useTranslations("Event")

  return (
    <div
      role="group"
      aria-label={eventT(
        "filterByCategory",
      )}
      className="flex gap-2 overflow-x-auto pb-2"
    >
      {EVENT_CATEGORIES.map(
        (category) => {
          const selected =
            selectedCategory ===
            category

          const {
            icon: Icon,
            color,
          } = CATEGORY_STYLE[category]

          return (
            <button
              key={category}
              type="button"
              aria-pressed={
                selected
              }
              onClick={() =>
                onCategoryChange(
                  category,
                )
              }
              style={
                selected
                  ? {
                    backgroundColor: color,
                    borderColor: color,
                    boxShadow: `0 0 24px ${color}55`,
                  }
                  : {
                    borderColor: `${color}55`,
                  }
              }
              className={
                selected
                  ? "inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-5 py-2 text-sm font-black text-black"
                  : "inline-flex items-center gap-2 whitespace-nowrap rounded-full border bg-white/[0.03] px-5 py-2 text-sm font-semibold text-white/80 transition hover:-translate-y-0.5 hover:bg-white/[0.07] hover:text-white"
              }
            >
              <Icon
                aria-hidden="true"
                className="h-4 w-4"
                style={
                  selected
                    ? undefined
                    : { color }
                }
              />
              {t(category)}
            </button>
          )
        },
      )}
    </div>
  )
}