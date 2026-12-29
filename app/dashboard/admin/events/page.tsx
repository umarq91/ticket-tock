import { eventCoverUrl } from "@/lib/events/defaultCover"
import type {
  Metadata,
} from "next"
import Link from "next/link"
import {
  redirect,
} from "next/navigation"
import {
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  MapPin,
} from "lucide-react"
import {
  getFormatter,
  getLocale,
  getTranslations,
} from "next-intl/server"

import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
  dbConnect,
} from "@/lib/dbConnect"
import Event from "@/models/Event"
import { QueueTitle, STAFF_DATE } from "@/components/admin/Queue"
import { ShowMore } from "@/components/motion"
import { EmptyState, Page, PageHeader, SectionTitle } from "@/components/ui/Page"

export const dynamic =
  "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "AdminEvents",
    )

  return {
    title:
      t("metadata.title"),

    description:
      t(
        "metadata.description",
      ),

    robots: {
      index: false,
      follow: false,
    },
  }
}

const STATUS_TONES: Record<string, string> = {
  published: "lime",
  pending_review: "warning",
  cancelled: "danger",
  rejected: "danger",
}

export default async function AdminEventsPage() {
  const [
    user,
    locale,
    t,
    format,
  ] = await Promise.all([
    requireCurrentUser(),
    getLocale(),
    getTranslations(
      "AdminEvents",
    ),
    getFormatter(),
  ])

  if (
    user.role !== "admin"
  ) {
    redirect(
      "/unauthorised",
    )
  }

  await dbConnect()

  // Every event except unfinished drafts. Events waiting for review come
  // first, then the rest with the most recent start date first.
  const allEvents =
    await Event.find({
      status: {
        $ne: "draft",
      },
    })
      .select(
        [
          "slug",
          "content",
          "coverImage",
          "startsAt",
          "timezone",
          "location",
          "category",
          "status",
          "submittedAt",
          "cancellationRequestedAt",
        ].join(" "),
      )
      .sort({
        startsAt: -1,
      })
      .limit(200)
      .lean()

  // Cancellation requests first (sales are paused until an admin
  // decides), then events waiting for review, then everything else.
  const needsCancellationDecision = (
    event: (typeof allEvents)[number],
  ) =>
    Boolean(event.cancellationRequestedAt) &&
    event.status !== "cancelled"

  const events = [
    ...allEvents.filter(
      needsCancellationDecision,
    ),
    ...allEvents.filter(
      (event) =>
        !needsCancellationDecision(event) &&
        event.status ===
        "pending_review",
    ),
    ...allEvents.filter(
      (event) =>
        !needsCancellationDecision(event) &&
        event.status !==
        "pending_review",
    ),
  ]

  const ui =
    await getTranslations(
      "UiDashboard.adminEvents",
    )

  const actionCount =
    allEvents.filter(
      (event) =>
        needsCancellationDecision(event) ||
        event.status ===
        "pending_review",
    ).length

  const back = await getTranslations("DashboardBack")

  function renderEvent(event: (typeof allEvents)[number]) {
    const content =
      locale ===
        "en"
        ? event.content
          ?.en ??
        event.content
          ?.es
        : event.content
          ?.es ??
        event.content
          ?.en

    return (
      <Link
        key={
          event._id.toString()
        }
        href={
          event.status ===
            "pending_review"
            ? `/dashboard/admin/events/${event._id.toString()}`
            : `/dashboard/events/${event._id.toString()}/edit`
        }
        className="tt-card tt-card-hover group flex items-center gap-4 p-3 sm:gap-5 sm:p-4"
      >
        {eventCoverUrl(event) ? (
          <img
            src={
              eventCoverUrl(event)
            }
            alt=""
            className="h-20 w-20 shrink-0 rounded-md object-cover sm:h-24 sm:w-28"
          />
        ) : (
          <div className="h-20 w-20 shrink-0 rounded-md bg-white/5 sm:h-24 sm:w-28" />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="tt-chip"
              data-tone={STATUS_TONES[event.status]}
            >
              <span aria-hidden className="tt-dot" />
              {t.has(
                `statuses.${event.status}`,
              )
                ? t(
                    `statuses.${event.status}`,
                  )
                : event.status}
            </span>

            {needsCancellationDecision(event) && (
              <span className="tt-chip" data-tone="danger">
                <span aria-hidden className="tt-dot" />
                {t("cancellationRequested")}
              </span>
            )}
          </div>

          <h2 className="mt-2 min-w-0 truncate text-lg font-bold text-white">
            {content
              ?.title ??
              t(
                "unknownEvent",
              )}
          </h2>

          <div className="mt-1 flex flex-col gap-1 text-sm text-white/80 sm:flex-row sm:gap-5">
            <span className="tt-mono flex items-center gap-2 text-lime">
              <CalendarDays aria-hidden className="h-4 w-4" />

              {format.dateTime(
                event.startsAt,
                { ...STAFF_DATE, timeZone: event.timezone },
              )}
            </span>

            <span className="flex min-w-0 items-center gap-2">
              <MapPin aria-hidden className="h-4 w-4 shrink-0" />

              <span className="truncate">
                {
                  event
                    .location
                    .venueName
                }
                ,{" "}
                {
                  event
                    .location
                    .city
                }
              </span>
            </span>
          </div>
        </div>

        <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-lime transition-transform group-hover:translate-x-1" />
      </Link>
    )
  }

  const actionEvents = events.slice(0, actionCount)
  const otherEvents = events.slice(actionCount)

  return (
    <Page>
      <PageHeader
        back={{ href: "/dashboard", label: back("label") }}
        title={<QueueTitle count={actionCount}>{t("title")}</QueueTitle>}
      />

      {events.length === 0 && (
        <EmptyState icon={ClipboardCheck} title={t("empty.title")} description={t("empty.description")} />
      )}

      {actionEvents.length > 0 && (
        <section className="mb-12">
          <SectionTitle>{ui("needsActionTitle")}</SectionTitle>
          <p className="-mt-2 mb-4 text-sm leading-6 text-muted">{ui("needsActionBody")}</p>
          <div className="space-y-3">{actionEvents.map(renderEvent)}</div>
        </section>
      )}

      {otherEvents.length > 0 && (
        <section>
          <SectionTitle>{ui("otherTitle")}</SectionTitle>
          <ShowMore limit={8} className="space-y-3">
            {otherEvents.map(renderEvent)}
          </ShowMore>
        </section>
      )}
    </Page>
  )
}
