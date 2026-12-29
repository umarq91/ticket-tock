// app/dashboard/check-in/[eventId]/page.tsx
//
// Door control (Cantina item 8): the guest list for one event. Search by
// name or ticket code, check someone in with a tap, see sold / in / to
// come, print it or download it as a backup.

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

import {
  DoorGuestList,
} from "@/components/check-in/DoorGuestList"
import { Page } from "@/components/ui/Page"
import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
  authorizeDoor,
  doorLocale,
} from "@/lib/checkin/doorRequest"
import {
  buildDoorList,
} from "@/lib/checkin/doorList"

export const dynamic =
  "force-dynamic"

interface PageProps {
  params: Promise<{
    eventId: string
  }>
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("DoorList")

  return {
    title: t("metadata.title"),
    robots: {
      index: false,
      follow: false,
    },
  }
}

export default async function DoorListPage({
  params,
}: PageProps) {
  const [
    user,
    { eventId },
  ] = await Promise.all([
    requireCurrentUser(),
    params,
  ])

  const door = await authorizeDoor({
    userId: user.id,
    eventId,
  })

  if (!door.ok) {
    redirect(
      door.status === 403
        ? "/unauthorised"
        : "/dashboard/check-in",
    )
  }

  const list = await buildDoorList({
    event: door.event,
    access: door.access,
    locale: doorLocale(await getLocale()),
  })

  // The QR hashes are only for the app's offline scanner.
  const tickets = list.tickets.map((ticket) => ({
    publicId: ticket.publicId,
    code: ticket.code,
    ticketNumber: ticket.ticketNumber,
    name: ticket.name,
    email: ticket.email,
    tierName: ticket.tierName,
    status: ticket.status,
    checkedInAt: ticket.checkedInAt,
  }))

  return (
    <Page className="print:max-w-none print:bg-white print:p-0">
      <DoorGuestList
        eventId={list.event.id}
        event={list.event}
        initialCounts={list.counts}
        initialTickets={tickets}
        showsFullNames={list.showsFullNames}
        generatedAt={list.generatedAt}
      />
    </Page>
  )
}
