// app/api/mobile/events/route.ts

import {
  NextRequest,
  NextResponse,
} from "next/server"

import {
  getPublicHomeEvents,
} from "@/lib/events/getPublicHomeEvents"

export const dynamic =
  "force-dynamic"

const SUPPORTED_LOCALES = [
  "es-MX",
  "en",
  "pt-BR",
] as const

type SupportedLocale =
  (typeof SUPPORTED_LOCALES)[number]

function isSupportedLocale(
  value: string,
): value is SupportedLocale {
  return SUPPORTED_LOCALES.includes(
    value as SupportedLocale,
  )
}

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin":
      "*",

    "Access-Control-Allow-Methods":
      "GET, OPTIONS",

    "Access-Control-Allow-Headers":
      "Content-Type",

    "Cache-Control":
      "no-store",
  }
}

export async function GET(
  request: NextRequest,
) {
  try {
    const requestedLocale =
      request.nextUrl.searchParams.get(
        "locale",
      ) ?? "es-MX"

    const locale =
      isSupportedLocale(
        requestedLocale,
      )
        ? requestedLocale
        : "es-MX"

    const events =
      await getPublicHomeEvents({
        locale,

        limit: 48,
      })

    return NextResponse.json(
      {
        ok: true,

        events,
      },

      {
        status: 200,

        headers:
          corsHeaders(),
      },
    )
  } catch (error) {
    console.error(
      "Mobile events API error:",
      error,
    )

    return NextResponse.json(
      {
        ok: false,

        events: [],

        error:
          "events_load_failed",
      },

      {
        status: 500,

        headers:
          corsHeaders(),
      },
    )
  }
}

export function OPTIONS() {
  return new NextResponse(
    null,

    {
      status: 204,

      headers:
        corsHeaders(),
    },
  )
}