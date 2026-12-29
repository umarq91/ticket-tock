import type {
  Metadata,
} from "next"
import {
  notFound,
  redirect,
} from "next/navigation"
import {
  CalendarDays,
  Clock3,
  ImageIcon,
  MapPin,
  Ticket,
  Users,
} from "lucide-react"
import {
  Types,
} from "mongoose"
import {
  getFormatter,
  getLocale,
  getTranslations,
} from "next-intl/server"

import {
  EventReviewControls,
} from "@/components/admin/EventReviewControls"
import { STAFF_DATE } from "@/components/admin/Queue"
import { Expandable } from "@/components/motion"
import { Page, PageHeader } from "@/components/ui/Page"
import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
  dbConnect,
} from "@/lib/dbConnect"
import Event from "@/models/Event"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import TicketTier from "@/models/TicketTier"

export const dynamic =
  "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "AdminEventReview",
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

interface AdminEventReviewPageProps {
  params: Promise<{
    eventId: string
  }>
}

const ZERO_DECIMAL_CURRENCIES =
  new Set([
    "CLP",
    "JPY",
    "KRW",
  ])

const CATEGORY_TRANSLATION_KEYS = {
  sports: "Sports",
  concerts: "Concerts",
  nightlife: "Nightlife",
  theater: "Theater",
  festivals: "Festivals",
  comedy: "Comedy",
  family: "Family",
  other: "Other",
} as const

function toMajorUnits(
  amount: number,
  currency: string,
) {
  return ZERO_DECIMAL_CURRENCIES.has(
    currency.toUpperCase(),
  )
    ? amount
    : amount / 100
}

export default async function AdminEventReviewPage({
  params,
}: AdminEventReviewPageProps) {
  const {
    eventId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      eventId,
    )
  ) {
    notFound()
  }

  const [
    user,
    locale,
    t,
    categoryT,
    format,
  ] = await Promise.all([
    requireCurrentUser(),

    getLocale(),

    getTranslations(
      "AdminEventReview",
    ),

    getTranslations(
      "EventCategories",
    ),

    getFormatter(),
  ])

  if (
    user.role !==
    "admin"
  ) {
    redirect(
      "/unauthorised",
    )
  }

  const ui =
    await getTranslations(
      "UiDashboard.eventReview",
    )

  await dbConnect()

  const event =
    await Event.findById(
      eventId,
    ).lean()

  if (
    !event ||
    event.status !==
    "pending_review"
  ) {
    notFound()
  }

  const [
    tiers,
    schedules,
  ] = await Promise.all([
    TicketTier.find({
      eventId:
        event._id,
    })
      .sort({
        displayOrder: 1,
        createdAt: 1,
      })
      .lean(),

    PriceDropSchedule.find({
      eventId:
        event._id,
    }).lean(),
  ])

  const scheduleMap =
    new Map(
      schedules.map(
        (schedule) => [
          schedule.ticketTierId.toString(),
          schedule,
        ],
      ),
    )

  const content =
    locale === "pt-BR"
      ? event.content?.pt ??
      event.content?.es ??
      event.content?.en
      : locale === "en"
        ? event.content?.en ??
        event.content?.es ??
        event.content?.pt
        : event.content?.es ??
        event.content?.en ??
        event.content?.pt

  if (!content) {
    notFound()
  }

  const galleryImages =
    [...event.galleryImages]
      .sort(
        (
          first,
          second,
        ) =>
          first.displayOrder -
          second.displayOrder,
      )

  return (
    <Page width="wide">
      <PageHeader
        back={{ href: "/dashboard/admin/events", label: t("back") }}
        title={content.title}
        description={content.shortDescription || undefined}
        meta={<>
          <span className="tt-chip" >
            {categoryT(
              CATEGORY_TRANSLATION_KEYS[
              event.category
              ],
            )}
          </span>

          <span className="tt-chip tt-mono">
            {
              event.sourceLocale
            }
          </span>

          <span className="tt-chip" data-tone="warning">
            <span aria-hidden className="tt-dot" />
            {t(
              "pendingReview",
            )}
          </span>
        </>}
      />

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-8">
            <section className="overflow-hidden tt-card">
              {event.coverImage
                ?.url ? (
                <img
                  src={
                    event
                      .coverImage
                      .url
                  }
                  alt={
                    event
                      .coverImage
                      .alt ??
                    content.title
                  }
                  className="aspect-[16/6] w-full object-cover"
                />
              ) : (
                <div className="flex aspect-[16/6] items-center justify-center bg-white/5">
                  <ImageIcon className="h-10 w-10 text-lime" />
                </div>
              )}

              <div className="p-6 sm:p-8">
                <div className="grid gap-4 text-sm text-white/85 sm:grid-cols-2">
                  <Information
                    icon={
                      CalendarDays
                    }
                    label={t(
                      "eventDate",
                    )}
                    value={format.dateTime(
                      event.startsAt,
                      { ...STAFF_DATE, weekday: "short", timeZone: event.timezone },
                    )}
                  />

                  <Information
                    icon={MapPin}
                    label={t(
                      "location",
                    )}
                    value={[
                      event.location
                        .venueName,

                      event.location
                        .city,

                      event.location
                        .country,
                    ]
                      .filter(
                        Boolean,
                      )
                      .join(", ")}
                  />

                  {event.doorsOpenAt && (
                    <Information
                      icon={
                        Clock3
                      }
                      label={t(
                        "doorsOpen",
                      )}
                      value={format.dateTime(
                        event.doorsOpenAt,
                        {
                          timeStyle:
                            "short",

                          timeZone:
                            event.timezone,
                        },
                      )}
                    />
                  )}

                  <Information
                    icon={Users}
                    label={t(
                      "minimumAge",
                    )}
                    value={
                      event.minimumAge ===
                        null
                        ? t(
                          "allAges",
                        )
                        : t(
                          "ageValue",
                          {
                            age:
                              event.minimumAge,
                          },
                        )
                    }
                  />
                </div>
              </div>
            </section>

            <section className="tt-card p-6 sm:p-8">
              <h2 className="text-xl font-bold text-white">
                {t(
                  "eventDescription",
                )}
              </h2>

              <div className="mt-5 whitespace-pre-line text-sm leading-7 text-white/82">
                {content.description}
              </div>
            </section>

            <section className="tt-card p-6 sm:p-8">
              <h2 className="text-xl font-bold text-white">
                {t(
                  "venueDetails",
                )}
              </h2>

              <p className="mt-5 font-semibold text-white">
                {
                  event.location
                    .venueName
                }
              </p>

              <p className="mt-2 text-sm leading-6 text-white/80">
                {[
                  event.location
                    .addressLine1,

                  event.location
                    .addressLine2,

                  event.location
                    .city,

                  event.location
                    .region,

                  event.location
                    .postalCode,

                  event.location
                    .country,
                ]
                  .filter(
                    Boolean,
                  )
                  .join(", ")}
              </p>
            </section>

            <section className="tt-card p-6 sm:p-8">
              <div className="flex items-center gap-3">
                <Ticket className="h-5 w-5 text-lime" />

                <h2 className="text-xl font-bold text-white">
                  {t(
                    "ticketTiers",
                  )}
                </h2>
              </div>

              {tiers.length ===
                0 ? (
                <p className="mt-5 text-sm text-white/80">
                  {t(
                    "noTicketTiers",
                  )}
                </p>
              ) : (
                <div className="mt-6 space-y-4">
                  {tiers.map(
                    (tier) => {
                      const tierContent =
                        locale === "pt-BR"
                          ? tier.content?.pt ??
                          tier.content?.es ??
                          tier.content?.en
                          : locale === "en"
                            ? tier.content?.en ??
                            tier.content?.es ??
                            tier.content?.pt
                            : tier.content?.es ??
                            tier.content?.en ??
                            tier.content?.pt

                      const schedule =
                        scheduleMap.get(
                          tier._id.toString(),
                        )

                      return (
                        <div
                          key={
                            tier._id.toString()
                          }
                          className="rounded-md border border-line p-5"
                        >
                          <div className="flex justify-between gap-5">
                            <div>
                              <p className="font-bold text-white">
                                {tierContent
                                  ?.name ??
                                  t(
                                    "unnamedTier",
                                  )}
                              </p>

                              {tierContent
                                ?.description && (
                                  <p className="mt-2 text-xs leading-5 text-white/80">
                                    {
                                      tierContent.description
                                    }
                                  </p>
                                )}
                            </div>

                            <div className="shrink-0 text-right">
                              {tier.originalPrice >
                                tier.currentPrice && (
                                  <p className="text-sm text-white/75 line-through">
                                    {format.number(
                                      toMajorUnits(
                                        tier.originalPrice,
                                        tier.currency,
                                      ),
                                      {
                                        style:
                                          "currency",
                                        currencyDisplay:
                                          "code",

                                        currency:
                                          tier.currency,
                                      },
                                    )}
                                  </p>
                                )}

                              <p className="mt-1 font-bold text-lime">
                                {format.number(
                                  toMajorUnits(
                                    tier.currentPrice,
                                    tier.currency,
                                  ),
                                  {
                                    style:
                                      "currency",
                                    currencyDisplay:
                                      "code",

                                    currency:
                                      tier.currency,
                                  },
                                )}
                              </p>
                            </div>
                          </div>

                          <div className="mt-4 grid gap-3 text-sm text-white/80 sm:grid-cols-3">
                            <p>
                              {t(
                                "quantity",
                                {
                                  count:
                                    tier.totalQuantity,
                                },
                              )}
                            </p>

                            <p>
                              {t(
                                "purchaseRange",
                                {
                                  minimum:
                                    tier.minimumPurchase,

                                  maximum:
                                    tier.maximumPurchase,
                                },
                              )}
                            </p>

                            <p>
                              {t(
                                "minimumPrice",
                                {
                                  price:
                                    format.number(
                                      toMajorUnits(
                                        tier.minimumPrice,
                                        tier.currency,
                                      ),
                                      {
                                        style:
                                          "currency",
                                        currencyDisplay:
                                          "code",

                                        currency:
                                          tier.currency,
                                      },
                                    ),
                                },
                              )}
                            </p>
                          </div>

                          {schedule && (
                            <div className="mt-4 rounded-md bg-white/[0.03] p-4 text-sm text-white/80">
                              <p className="font-semibold text-white">
                                {t(
                                  "pricingSchedule",
                                )}
                              </p>

                              <p className="mt-2">
                                {t(
                                  "scheduleSummary",
                                  {
                                    trigger:
                                      schedule.trigger,

                                    type:
                                      schedule.dropType,

                                    value:
                                      schedule.dropValue,
                                  },
                                )}
                              </p>
                            </div>
                          )}
                        </div>
                      )
                    },
                  )}
                </div>
              )}
            </section>

            {galleryImages.length >
              0 && (
                <section>
                  <h2 className="text-xl font-bold text-white">
                    {t(
                      "gallery",
                    )}
                  </h2>

                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    {galleryImages.map(
                      (image) => (
                        <img
                          key={
                            image.key
                          }
                          src={
                            image.url
                          }
                          alt={
                            image.alt ??
                            content.title
                          }
                          className="aspect-[4/3] w-full rounded-md object-cover"
                        />
                      ),
                    )}
                  </div>
                </section>
              )}
          </div>

          <aside>
            <div className="sticky top-24 space-y-4">
              <EventReviewControls
                eventId={
                  event._id.toString()
                }
              />
              <Expandable
                className="tt-card px-5"
                summary={<span className="text-sm font-semibold text-white">{ui("checklistTitle")}</span>}
                bodyClassName="pb-4"
              >
                <ul className="space-y-2 text-sm leading-6 text-white/80">
                  {(["checkTitle", "checkDate", "checkTiers", "checkImages"] as const).map(key => (
                    <li key={key} className="flex gap-2"><span aria-hidden className="text-lime">✓</span>{ui(key)}</li>
                  ))}
                </ul>
              </Expandable>
            </div>
          </aside>
        </div>
    </Page>
  )
}

function Information({
  icon: Icon,
  label,
  value,
}: {
  icon:
  typeof CalendarDays

  label: string
  value: string
}) {
  return (
    <div className="flex gap-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-lime" />

      <div>
        <p className="text-sm text-white/75">
          {label}
        </p>

        <p className="mt-1 text-sm text-white">
          {value}
        </p>
      </div>
    </div>
  )
}