// app/api/events/[slug]/cover/route.tsx
//
// Branded default cover for events published without an image (Cantina
// build list item 4). Shows the event name, date and venue. Only events that
// buyers can already see get one; drafts and events under review do not.

import { currentLocale } from "@/i18n/config"
import {
  NextResponse,
} from "next/server"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  renderDefaultCover,
} from "@/lib/events/defaultCover"
import Event, {
  type EventStatus,
} from "@/models/Event"

export const runtime = "nodejs"

const VISIBLE_STATUSES: EventStatus[] = [
  "published",
  "paused",
  "cancelled",
  "completed",
]

const LOCALES = {
  "es-MX": "es",
  en: "en",
  "pt-BR": "pt",
} as const

type CoverLocale =
  keyof typeof LOCALES

function isCoverLocale(
  value: string | null,
): value is CoverLocale {
  return (
    value !== null &&
    value in LOCALES
  )
}

export async function GET(
  request: Request,
  {
    params,
  }: {
    params: Promise<{
      slug: string
    }>
  },
) {
  const {
    slug,
  } = await params

  await dbConnect()

  const event =
    await Event.findOne({
      slug,
      status: {
        $in: VISIBLE_STATUSES,
      },
    })
      .select(
        "content sourceLocale startsAt timezone location.venueName",
      )
      .lean()

  if (!event) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "event_not_found",
      },
      {
        status: 404,
      },
    )
  }

  // ?lang= picks the language; otherwise the promoter's own.
  const requested =
    currentLocale(
      new URL(request.url)
        .searchParams
        .get("lang"),
    )

  const locale: CoverLocale =
    isCoverLocale(requested)
      ? requested
      : currentLocale(event.sourceLocale) as CoverLocale

  const content =
    event.content?.[
      LOCALES[locale]
    ] ??
    event.content?.es ??
    event.content?.en ??
    event.content?.pt

  const dateLabel =
    new Intl.DateTimeFormat(
      locale,
      {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone:
          event.timezone,
      },
    ).format(
      event.startsAt,
    )

  try {
    return await renderDefaultCover({
      title:
        content?.title ??
        "Ticket-Tock",

      dateLabel,

      venueName:
        event.location
          ?.venueName ?? "",
    })
  } catch (error) {
    console.error(
      "Default cover error:",
      error instanceof Error
        ? error.message
        : error,
    )

    return NextResponse.json(
      {
        ok: false,
        error:
          "cover_render_failed",
      },
      {
        status: 500,
      },
    )
  }
}
