// app/dashboard/check-in/page.tsx

import type {
  Metadata,
} from "next"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import {
  redirect,
} from "next/navigation"
import {
  getLocale,
  getTranslations,
} from "next-intl/server"

import {
  TicketScanner,
} from "@/components/check-in/TicketScanner"
import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
  doorLocale,
} from "@/lib/checkin/doorRequest"
import {
  listDoorEvents,
} from "@/lib/checkin/doorList"
import {
  getWebActingPromoter,
} from "@/lib/team/context"
import {
  can,
} from "@/lib/team/permissions"
import User from "@/models/User"

import { Handoff } from "@/components/motion"
import { Page, PageHeader, SectionTitle } from "@/components/ui/Page"

export const dynamic =
  "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "CheckInPage",
    )

  return {
    title: t("metadata.title"),
    description:
      t("metadata.description"),
    robots: {
      index: false,
      follow: false,
    },
  }
}

export default async function CheckInPage() {
  const [
    user,
    t,
    tDoor,
    back,
    locale,
  ] = await Promise.all([
    requireCurrentUser(),
    getTranslations(
      "CheckInPage",
    ),
    getTranslations(
      "DoorList",
    ),
    getTranslations("DashboardBack"),
    getLocale(),
  ])

  // Promoters and admins, or team members who may scan (door staff,
  // Cantina item 6). Each scan is checked against the ticket's event.
  if (
    user.role !== "promoter" &&
    user.role !== "admin"
  ) {
    const acting =
      await getWebActingPromoter(
        user.id,
      )

    if (
      !acting ||
      !can(
        acting.access,
        "checkin.scan",
      )
    ) {
      redirect("/unauthorised")
    }
  } else if (
    user.role === "promoter" &&
    user.promoterStatus !==
      "approved"
  ) {
    redirect("/dashboard")
  }

  // Guest lists (Cantina item 8): this team's events that can be
  // scanned now or soon.
  const acting =
    await getWebActingPromoter(
      user.id,
    )

  // Same rule as every scan: the promoter account must be approved.
  const ownerApproved =
    acting?.access.isAdmin ||
    (
      await User.findById(
        acting?.access.promoterId,
      )
        .select("promoterStatus")
        .lean()
    )?.promoterStatus ===
      "approved"

  const doorEvents =
    acting &&
    ownerApproved &&
    can(
      acting.access,
      "checkin.scan",
    )
      ? await listDoorEvents({
        promoterId:
          acting.access.promoterId,
        locale:
          doorLocale(locale),
      })
      : []

  const dateFormat =
    (timeZone: string) =>
      new Intl.DateTimeFormat(locale, {
        timeZone,
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })

  return (
    <Page width="narrow">
      <PageHeader back={{ href: "/dashboard", label: back("label") }} title={t("title")} />

      <Handoff>
        <TicketScanner />

        {doorEvents.length > 0 && (
          <section className="mt-12">
            <SectionTitle>{tDoor("eventsTitle")}</SectionTitle>
            <ul className="divide-y divide-line border-y border-line">
              {doorEvents.map((event) => (
                <li key={event.id}>
                  <Link
                    href={`/dashboard/check-in/${event.id}`}
                    className="group flex min-h-16 items-center gap-4 py-4 hover:bg-surface"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-bold text-white">{event.title ?? tDoor("untitled")}</span>
                      <span className="mt-1 block text-sm leading-5 text-muted">
                        <span className="tt-mono text-lime">
                          {dateFormat(event.timezone).format(new Date(event.startsAt))}
                        </span>
                        {event.venueName ? ` · ${event.venueName}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-white">
                      {tDoor("eventCounts", { in: event.counts.checkedIn, sold: event.counts.sold })}
                    </span>
                    <ArrowRight aria-hidden className="size-5 shrink-0 text-lime transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Handoff>
    </Page>
  )
}
