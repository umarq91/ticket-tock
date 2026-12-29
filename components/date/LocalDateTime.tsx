"use client"

import {
  useLocale,
} from "next-intl"

import {
  useHydrated,
} from "@/lib/client/useHydrated"

interface LocalDateTimeProps {
  value:
    | string
    | Date

  className?: string
}

export function LocalDateTime({
  value,
  className,
}: LocalDateTimeProps) {
  const locale =
    useLocale()

  // Formatted in the browser's time zone, so it stays empty ("…") on the
  // server and during hydration, as before.
  const hydrated =
    useHydrated()

  const formattedDate =
    hydrated
      ? new Intl.DateTimeFormat(
        locale,
        {
          day: "numeric",
          month: "short",
          year: "numeric",

          hour: "numeric",
          minute: "2-digit",

          timeZoneName:
            "short",
        },
      ).format(
        value instanceof Date
          ? value
          : new Date(value),
      )
      : ""

  if (!formattedDate) {
    return (
      <span
        className={
          className
        }
      >
        …
      </span>
    )
  }

  return (
    <span
      className={
        className
      }
    >
      {formattedDate}
    </span>
  )
}