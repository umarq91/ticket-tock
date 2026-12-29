import { currentLocale } from "@/i18n/config"
import {
  NextResponse,
} from "next/server"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  getPublicDirectoryEvents,
} from "@/lib/events/getPublicDirectoryEvents"

import {
  EVENT_CATEGORIES,
  type EventCategory,
} from "@/types/event"

export const runtime =
  "nodejs"

export function OPTIONS() {
  return mobileOptionsResponse()
}

function parseNumber(
  value:
    string | null,
) {
  if (!value) {
    return null
  }

  const parsed =
    Number(value)

  return Number.isFinite(
    parsed,
  )
    ? parsed
    : null
}

function parseCategory(
  value:
    string | null,
): EventCategory {
  return EVENT_CATEGORIES.includes(
    value as
      EventCategory,
  )
    ? value as
        EventCategory
    : "All"
}

export async function GET(
  request: Request,
) {
  try {
    const url =
      new URL(
        request.url,
      )

    const locale =
      currentLocale(
        url.searchParams.get(
          "locale",
        ) ??
        "es-MX",
      )

    const page =
      Math.max(
        1,

        Number.parseInt(
          url.searchParams.get(
            "page",
          ) ??
            "1",

          10,
        ) || 1,
      )

    const pageSize =
      Math.min(
        24,

        Math.max(
          1,

          Number.parseInt(
            url.searchParams.get(
              "pageSize",
            ) ??
              "12",

            10,
          ) || 12,
        ),
      )

    const query =
      url.searchParams
        .get("q")
        ?.trim() ||
      null

    const category =
      parseCategory(
        url.searchParams.get(
          "category",
        ),
      )

    const latitude =
      parseNumber(
        url.searchParams.get(
          "lat",
        ),
      )

    const longitude =
      parseNumber(
        url.searchParams.get(
          "lng",
        ),
      )

    const countryCode =
      url.searchParams
        .get("country")
        ?.trim()
        .toUpperCase() ||
      null

    const validLatitude =
      latitude !== null &&
      latitude >= -90 &&
      latitude <= 90

    const validLongitude =
      longitude !== null &&
      longitude >= -180 &&
      longitude <= 180

    const hasLocation =
      validLatitude &&
      validLongitude

    const result =
      await getPublicDirectoryEvents({
        locale,

        page,

        pageSize,

        query,

        category,

        latitude:
          hasLocation
            ? latitude
            : null,

        longitude:
          hasLocation
            ? longitude
            : null,

        countryCode:
          hasLocation
            ? countryCode
            : null,
      })

    return NextResponse.json(
      {
        ok: true,

        data:
          result,
      },
      {
        headers: {
          ...mobileCorsHeaders,

          "Cache-Control":
            "no-store",
        },
      },
    )
  } catch (error) {
    console.error(
      "Mobile event directory failed:",
      error,
    )

    return NextResponse.json(
      {
        ok: false,

        error:
          "events_unavailable",
      },
      {
        status: 500,

        headers: {
          ...mobileCorsHeaders,

          "Cache-Control":
            "no-store",
        },
      },
    )
  }
}