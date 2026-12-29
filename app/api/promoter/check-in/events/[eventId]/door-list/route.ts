// api/promoter/check-in/events/[eventId]/door-list
//
// Door control on the website (Cantina item 8): the guest list as JSON
// (the page refreshes with it) or ?format=csv, a paper/spreadsheet backup
// for the door if every phone fails. The QR hashes are left out of both:
// only the app's offline scanner needs them.

import type {
  NextRequest,
} from "next/server"
import {
  NextResponse,
} from "next/server"
import {
  getLocale,
} from "next-intl/server"

import {
  auth,
} from "@/auth"
import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
import {
  authorizeDoor,
  doorLocale,
} from "@/lib/checkin/doorRequest"
import {
  buildDoorList,
} from "@/lib/checkin/doorList"
import {
  csvField,
} from "@/lib/checkin/doorRules"

interface RouteProps {
  params: Promise<{
    eventId: string
  }>
}

const CSV_HEADERS: Record<string, string[]> = {
  en: ["Name", "Email", "Ticket type", "Code", "Status", "Checked in at"],
  "es-MX": ["Nombre", "Email", "Tipo de entrada", "Código", "Estado", "Ingresó a las"],
  "pt-BR": ["Nome", "Email", "Tipo de ingresso", "Código", "Status", "Entrou às"],
}

const CSV_STATUS: Record<string, Record<string, string>> = {
  en: { active: "Not in yet", used: "Checked in", listed_for_resale: "Listed for resale (not valid)" },
  "es-MX": { active: "Por llegar", used: "Ingresó", listed_for_resale: "En reventa (no válida)" },
  "pt-BR": { active: "Falta entrar", used: "Entrou", listed_for_resale: "À venda (não válido)" },
}

export async function GET(
  request: NextRequest,
  { params }: RouteProps,
) {
  const session = await auth()

  if (!session?.user?.id) {
    return apiError("authentication_required", 401)
  }

  const { eventId } = await params
  const door = await authorizeDoor({ userId: session.user.id, eventId })

  if (!door.ok) {
    return apiError(door.error, door.status)
  }

  const locale = doorLocale(await getLocale())
  const list = await buildDoorList({
    event: door.event,
    access: door.access,
    locale,
  })

  const tickets = list.tickets.map((ticket) => {
    const { tokenHash: _tokenHash, ...rest } = ticket
    void _tokenHash
    return rest
  })

  if (request.nextUrl.searchParams.get("format") !== "csv") {
    return apiSuccess(
      { ...list, tickets },
    )
  }

  const time = new Intl.DateTimeFormat(locale, {
    timeZone: list.event.timezone,
    hour: "2-digit",
    minute: "2-digit",
  })

  const lines = [
    CSV_HEADERS[locale].map(csvField).join(","),
    ...tickets.map((ticket) =>
      [
        ticket.name,
        ticket.email,
        ticket.tierName,
        ticket.code,
        CSV_STATUS[locale][ticket.status] ?? ticket.status,
        ticket.checkedInAt ? time.format(new Date(ticket.checkedInAt)) : "",
      ]
        .map(csvField)
        .join(","),
    ),
  ]

  const fileName = `guest-list-${(list.event.title ?? "event")
    .normalize("NFD")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()
    .slice(0, 60) || "event"}.csv`

  // BOM so Excel opens accents correctly.
  return new NextResponse(`﻿${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  })
}
