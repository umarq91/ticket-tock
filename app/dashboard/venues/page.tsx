import type {
  Metadata,
} from "next"
import Link from "next/link"
import {
  redirect,
} from "next/navigation"
import {
  Building2,
  MapPin,
  Plus,
  Users,
} from "lucide-react"
import {
  Types,
} from "mongoose"
import {
  getTranslations,
} from "next-intl/server"

import {
  VenueManagementActions,
} from "@/components/venues/VenueManagementActions"
import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
  dbConnect,
} from "@/lib/dbConnect"
import Event from "@/models/Event"
import Venue from "@/models/Venue"

import { Handoff, ShowMore } from "@/components/motion"

export const dynamic =
  "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "VenuesPage",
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

interface VenueEventCount {
  _id: Types.ObjectId
  count: number
}

export default async function VenuesPage() {
  const [
    user,
    t,
  ] = await Promise.all([
    requireCurrentUser(),
    getTranslations(
      "VenuesPage",
    ),
  ])

  if (
    user.role !==
      "promoter" &&
    user.role !==
      "admin"
  ) {
    redirect(
      "/unauthorised",
    )
  }

  if (
    user.role ===
      "promoter" &&
    user.promoterStatus !==
      "approved"
  ) {
    redirect(
      "/dashboard",
    )
  }

  await dbConnect()

  const venueQuery =
    user.role === "admin"
      ? {}
      : {
          promoterId:
            new Types.ObjectId(
              user.id,
            ),
        }

  const venues =
    await Venue.find(
      venueQuery,
    )
      .sort({
        active: -1,
        name: 1,
      })
      .lean()

  const venueIds =
    venues.map(
      (venue) =>
        venue._id,
    )

  const eventCounts =
    venueIds.length > 0
      ? await Event.aggregate<VenueEventCount>([
          {
            $match: {
              venueId: {
                $in:
                  venueIds,
              },
            },
          },
          {
            $group: {
              _id:
                "$venueId",
              count: {
                $sum: 1,
              },
            },
          },
        ])
      : []

  const eventCountMap =
    new Map(
      eventCounts.map(
        (entry) => [
          entry._id.toString(),
          entry.count,
        ],
      ),
    )

  return (
    <main className="min-h-[calc(100vh-4rem)] tt-stage">
      <Handoff className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-lime">
              {t("eyebrow")}
            </p>

            <h1 className="tt-display mt-3 text-3xl text-white sm:text-4xl">
              {t("title")}
            </h1>

            <p className="mt-3 max-w-2xl text-sm leading-6 text-white/78">
              {t(
                "description",
              )}
            </p>
          </div>

          <Link
            href="/dashboard/venues/new"
            className="tt-primary w-fit gap-2"
          >
            <Plus className="h-4 w-4" />

            {t("addVenue")}
          </Link>
        </div>

        {venues.length ===
        0 ? (
          <div className="mt-10 rounded-md border border-dashed border-line px-6 py-16 text-center">
            <Building2 aria-hidden className="mx-auto h-9 w-9 text-lime" />

            <h2 className="mt-5 text-lg font-bold text-white">
              {t(
                "empty.title",
              )}
            </h2>

            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-white/75">
              {t(
                "empty.description",
              )}
            </p>

            <Link
              href="/dashboard/venues/new"
              className="tt-primary mt-6 gap-2"
            >
              <Plus className="h-4 w-4" />

              {t("addVenue")}
            </Link>
          </div>
        ) : (
          <ShowMore limit={6} className="mt-10 grid gap-5 lg:grid-cols-2">
            {venues.map(
              (venue) => {
                const eventCount =
                  eventCountMap.get(
                    venue._id.toString(),
                  ) ?? 0

                return (
                  <article
                    key={
                      venue._id.toString()
                    }
                    className="tt-card p-6"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-xl font-bold text-white">
                            {
                              venue.name
                            }
                          </h2>

                          <span
                            className="tt-chip"
                            data-tone={venue.active ? "lime" : undefined}
                          >
                            {venue.active
                              ? t(
                                  "statuses.active",
                                )
                              : t(
                                  "statuses.inactive",
                                )}
                          </span>
                        </div>

                        <div className="mt-4 flex items-start gap-2 text-sm leading-6 text-white/78">
                          <MapPin className="mt-1 h-4 w-4 shrink-0 text-lime" />

                          <span>
                            {
                              venue.address
                            }
                          </span>
                        </div>
                      </div>

                      <Building2 className="h-6 w-6 shrink-0 text-white/60" />
                    </div>

                    <div className="mt-5 grid gap-3 border-y border-line py-4 sm:grid-cols-2">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-white/70">
                          {t(
                            "details.location",
                          )}
                        </p>

                        <p className="mt-1 text-sm text-white/65">
                          {[
                            venue.city,
                            venue.country,
                          ]
                            .filter(
                              Boolean,
                            )
                            .join(
                              ", ",
                            )}
                        </p>
                      </div>

                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-white/70">
                          {t(
                            "details.capacity",
                          )}
                        </p>

                        <p className="mt-1 flex items-center gap-2 text-sm text-white/65">
                          <Users className="h-4 w-4 text-white/70" />

                          {venue.capacity
                            ? t(
                                "capacity",
                                {
                                  count:
                                    venue.capacity,
                                },
                              )
                            : t(
                                "capacityUnknown",
                              )}
                        </p>
                      </div>
                    </div>

                    <div className="mt-5">
                      <VenueManagementActions
                        venueId={
                          venue._id.toString()
                        }
                        venueName={
                          venue.name
                        }
                        active={
                          venue.active
                        }
                        eventCount={
                          eventCount
                        }
                      />
                    </div>
                  </article>
                )
              },
            )}
          </ShowMore>
        )}
      </Handoff>
    </main>
  )
}