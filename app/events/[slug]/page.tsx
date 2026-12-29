import { PRICE_DROP_GUARANTEE_ENABLED } from "@/lib/features"
import { auth } from "@/auth"
import { CheckoutMobileReturn } from "@/components/checkout/CheckoutMobileReturn"
import { mobileAppLink } from "@/lib/mobile/appScheme"
import { getTockCreditBalance } from "@/lib/pricing/priceDropGuarantee"
import { BUY_NOW_SCHEDULE_FIELDS, getBuyNowSignals } from "@/lib/events/buyNowSignals"
import { eventSalesCloseAt, salesStillOpenFilter } from "@/lib/events/salesWindow"
import { HeroPriceCountdown } from "@/components/events/HeroPriceCountdown"
import { publicAvailability, resolveTicketsRemainingDisplay } from "@/lib/events/ticketsRemaining"
import type {
  Metadata,
} from "next"
import {
  notFound,
} from "next/navigation"
import {
  CalendarDays,
  Clock3,
  MapPin,
  ShieldCheck,
  Ticket,
  Users,
} from "lucide-react"
import {
  getFormatter,
  getLocale,
  getTranslations,
} from "next-intl/server"

import {
  getStageStates,
} from "@/lib/events/ticketStages"
import {
  EventTicketSelector,
  type PublicTicketTier,
} from "@/components/events/EventTicketSelector"
import {
  dbConnect,
} from "@/lib/dbConnect"
import Event from "@/models/Event"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import TicketTier from "@/models/TicketTier"
import User from "@/models/User"
import { getPlatformFeeDefaults } from "@/lib/commerce/getPlatformFeeDefaults"
import { absoluteEventCoverUrl } from "@/lib/events/defaultCover"
import { CategoryBadge } from "@/components/events/CategoryBadge"
import { getTockTradeResaleSummary } from "@/lib/commerce/tockTradeFeed"
import Link from "next/link"
import { ArrowRight, Repeat } from "lucide-react"

export const dynamic =
  "force-dynamic"

interface EventDetailsPageProps {
  params: Promise<{
    slug: string
  }>

  searchParams: Promise<{
    tier?: string
    // Set by Stripe's Back link (lib/commerce/createCheckoutSession.ts).
    checkout?: string
    source?: string
  }>
}

const CATEGORY_KEYS = {
  sports: "Sports",
  concerts: "Concerts",
  nightlife: "Nightlife",
  theater: "Theater",
  festivals: "Festivals",
  comedy: "Comedy",
  family: "Family",
  other: "Other",
} as const

const ZERO_DECIMAL_CURRENCIES =
  new Set([
    "CLP",
    "JPY",
    "KRW",
  ])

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

function resolveLocalizedContent<
  T extends {
    es?: unknown
    en?: unknown
    pt?: unknown
  },
>(
  content: T,
  locale: string,
) {
  if (locale === "pt-BR") {
    return (
      content.pt ??
      content.es ??
      content.en
    )
  }

  if (locale === "en") {
    return (
      content.en ??
      content.es ??
      content.pt
    )
  }

  return (
    content.es ??
    content.en ??
    content.pt
  )
}

export async function generateMetadata({
  params,
}: EventDetailsPageProps): Promise<Metadata> {
  const {
    slug,
  } = await params

  const locale =
    await getLocale()

  await dbConnect()

  const event =
    await Event.findOne({
      slug,
      status:
        "published",

      visibility: {
        $in: [
          "public",
          "unlisted",
        ],
      },
    })
      .select(
        "slug content coverImage",
      )
      .lean()

  if (!event) {
    return {
      title:
        "Event not found",
    }
  }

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
    return {
      title:
        "Event not found",
    }
  }

  return {
    title:
      content.title,

    description:
      content.shortDescription ??
      content.description.slice(
        0,
        160,
      ),

    openGraph: {
      title:
        content.title,

      description:
        content.shortDescription ??
        undefined,

      // The promoter's cover, or the branded default with name and date.
      images: [
        {
          url:
            absoluteEventCoverUrl(
              event,
            ),
        },
      ],
    },
  }
}

export default async function EventDetailsPage({
  params,
  searchParams,
}: EventDetailsPageProps) {
  const [
    {
      slug,
    },
    {
      tier:
      requestedTierId,
      checkout,
      source,
    },
  ] = await Promise.all([
    params,
    searchParams,
  ])

  // Back on Stripe during a checkout started in the app: this browser
  // isn't signed in, so hand the buyer back to the event in the app, which
  // closes the browser on "checkout=cancelled" (app/_layout.tsx there).
  if (
    checkout === "cancelled" &&
    source === "mobile"
  ) {
    return (
      <main className="flex min-h-[calc(100vh-4rem)] items-center justify-center tt-stage px-4 py-16">
        <CheckoutMobileReturn
          cancelled
          appReturnUrl={mobileAppLink(
            `events/${encodeURIComponent(slug)}?checkout=cancelled`,
          )}
        />
      </main>
    )
  }

  const [
    locale,
    t,
    categoryT,
    format,
  ] = await Promise.all([
    getLocale(),

    getTranslations(
      "EventDetails",
    ),

    getTranslations(
      "EventCategories",
    ),

    getFormatter(),
  ])

  await dbConnect()

  const now =
    new Date()

  const event =
    await Event.findOne({
      slug,

      status:
        "published",

      visibility: {
        $in: [
          "public",
          "unlisted",
        ],
      },

      // Upcoming, or started with sales still open (Cantina item 2).
      ...salesStillOpenFilter(
        now,
      ),
    }).lean()

  if (!event) {
    notFound()
  }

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

  const [
    tiers,
    promoter,
    feeDefaults,
    resaleSummary,
  ] = await Promise.all([
    TicketTier.find({
      eventId:
        event._id,

      status:
        "active",

      $expr: {
        $gt: [
          {
            $subtract: [
              "$totalQuantity",

              {
                $add: [
                  "$soldQuantity",
                  "$reservedQuantity",
                ],
              },
            ],
          },

          0,
        ],
      },
    })
      .sort({
        displayOrder: 1,
        currentPrice: 1,
      })
      .lean(),

    User.findById(
      event.promoterId,
    )
      .select(
        "customerServiceFeeRateBps",
      )
      .lean(),

    getPlatformFeeDefaults(),

    // Fans reselling tickets for this event on TockTrade. Never blocks the
    // page if it fails.
    getTockTradeResaleSummary(
      event._id.toString(),
      now,
    ).catch(
      (error: unknown) => {
        console.error(
          "Event page resale summary failed:",
          error,
        )

        return null
      },
    ),
  ])

  if (!promoter) {
    notFound()
  }

  // Live price drops, to show "next drop in …" on the ticket box.
  const activeSchedules =
    await PriceDropSchedule.find({
      ticketTierId: {
        $in: tiers.map(
          (tier) => tier._id,
        ),
      },
      status: "active",
    })
      .select(
        BUY_NOW_SCHEDULE_FIELDS,
      )
      .lean()

  // When each tier's current wait began, for Tock's ring.
  const lastChangeByTier =
    new Map(
      activeSchedules.map(
        (schedule) => [
          schedule.ticketTierId.toString(),
          schedule.lastDropAt ??
            schedule.startAt ??
            null,
        ],
      ),
    )

  // Drops left and sales since the last drop, for the "buy now" lines.
  const buyNowSignals =
    await getBuyNowSignals({
      tiers,
      schedules:
        activeSchedules,
      showCounts:
        resolveTicketsRemainingDisplay(event) ===
        "shown",
    })

  const nextDropByTier =
    new Map(
      activeSchedules.map(
        (schedule) => [
          schedule.ticketTierId.toString(),
          schedule.nextDropAt ?? null,
        ],
      ),
    )

  const customerServiceFeeRateBps =
    promoter
      .customerServiceFeeRateBps ??
    feeDefaults
      .customerServiceFeeRateBps

  // The signed-in customer's ready TockCredit, per currency, for the "Use
  // TockCredit" switch at checkout (major units).
  const viewer =
    await auth()

  const tockCredit: Record<string, number> = {}

  if (viewer?.user?.id) {
    const balances =
      await getTockCreditBalance(
        viewer.user.id,
      ).catch(() => [])

    for (const balance of balances) {
      if (balance.amount > 0) {
        tockCredit[balance.currency] =
          toMajorUnits(
            balance.amount,
            balance.currency,
          )
      }
    }
  }

  // Rising stages: only the stage on sale now is shown, with what comes next.
  const stageStates =
    getStageStates(
      tiers,
      event.ticketStages === true,
      now,
    )

  const serializedTiers:
    PublicTicketTier[] =
    tiers
      .filter(tier =>
        !stageStates.get(
          tier._id.toString(),
        )?.locked,
      )
      .map(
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

        const currency =
          tier.currency as
          PublicTicketTier["currency"]

        const salesStartAt =
          tier.salesStartAt ??
          event.salesStartAt

        const salesEndAt =
          tier.salesEndAt ??
          event.salesEndAt

        const salesStatus =
          salesStartAt &&
            salesStartAt > now
            ? "coming_soon"
            : salesEndAt &&
              salesEndAt <= now
              ? "sales_ended"
              : "on_sale"

        const salesStartLabel =
          salesStartAt
            ? format.dateTime(
              salesStartAt,
              {
                dateStyle:
                  "medium",

                timeStyle:
                  "short",

                timeZone:
                  event.timezone,
              },
            )
            : null

        return {
          id:
            tier._id.toString(),

          name:
            tierContent
              ?.name ??
            t(
              "unnamedTier",
            ),

          description:
            tierContent
              ?.description ??
            "",

          currency,

          originalPrice:
            toMajorUnits(
              tier.originalPrice,
              currency,
            ),

          currentPrice:
            toMajorUnits(
              tier.currentPrice,
              currency,
            ),

          // Counts left only when the promoter shows them (Cantina item 5);
          // stripped here so they never reach the browser.
          ...publicAvailability({
            event,
            availableQuantity:
              tier.totalQuantity -
              tier.soldQuantity -
              tier.reservedQuantity,
            maximumPurchase:
              Math.min(
                tier.maximumPurchase,
                8,
              ),
          }),

          minimumPurchase:
            tier.minimumPurchase,

          stageMode:
            event.ticketStages === true,

          stageNextPrice: (() => {
            const next =
              stageStates.get(
                tier._id.toString(),
              )?.next

            return next
              ? toMajorUnits(
                next.price,
                currency,
              )
              : null
          })(),

          maximumPurchase:
            Math.min(
              tier.maximumPurchase,
              8,
            ),

          salesStatus,
          salesStartAt:
            salesStartAt
              ?.toISOString() ??
            null,

          // For the rising-stages sold bar; left out when counts are
          // hidden (Cantina item 5).
          ...(resolveTicketsRemainingDisplay(event) ===
            "shown"
            ? {
              totalQuantity:
                tier.totalQuantity,

              soldQuantity:
                tier.soldQuantity,
            }
            : {}),

          floorPrice:
            toMajorUnits(
              tier.minimumPrice,
              currency,
            ),

          // Rising-stages events don't drop prices.
          nextPriceDropAt:
            event.ticketStages === true
              ? null
              : nextDropByTier
              .get(
                tier._id.toString(),
              )
              ?.toISOString() ??
            null,

          lastPriceChangeAt:
            event.ticketStages === true
              ? null
              : lastChangeByTier
              .get(
                tier._id.toString(),
              )
              ?.toISOString() ??
            null,

          dropsLeft:
            event.ticketStages === true
              ? null
              : buyNowSignals.get(
                tier._id.toString(),
              )?.dropsLeft ?? null,

          // Where the price ends after the drops left: the lowest it can really
          // go (the floor, or above it when the schedule ends first).
          lowestPrice: (() => {
            const lowest =
              buyNowSignals.get(
                tier._id.toString(),
              )?.lowestPrice

            return event.ticketStages === true ||
              typeof lowest !== "number"
              ? null
              : toMajorUnits(
                lowest,
                currency,
              )
          })(),

          soldSinceLastDrop:
            event.ticketStages === true
              ? null
              : buyNowSignals.get(
                tier._id.toString(),
              )?.soldSinceLastDrop ?? null,
        }
      },
    )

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

  // Nothing left to buy here (every tier gone or its sales over): the
  // TockTrade link becomes the main button.
  const soldOut =
    !serializedTiers.some(
      (tier) =>
        tier.salesStatus !==
        "sales_ended",
    )

  const resaleLine =
    resaleSummary
      ? t("tockTrade.line", {
        count:
          resaleSummary.count,
        price:
          format.number(
            toMajorUnits(
              resaleSummary.fromPrice,
              resaleSummary.currency,
            ),
            {
              style:
                "currency",
              currencyDisplay:
                "code",
              currency:
                resaleSummary.currency,
            },
          ),
      })
      : null

  const resaleHref =
    `/resale?event=${event._id.toString()}#tickets`

  // The promoter's cover, or the branded default with name and date.
  const coverUrl =
    absoluteEventCoverUrl(
      event,
    )

  return (
    <main className="min-h-screen tt-stage pb-28 lg:pb-0">
      <section className="relative overflow-hidden">
        {/* Soft colour glow taken from the cover; the cover itself is shown
            sharp in the card below. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 scale-110 bg-cover bg-center opacity-30 blur-3xl"
          style={{
            backgroundImage:
              `url("${coverUrl}")`,
          }}
        />

        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#08090b]/40 via-[#08090b]/70 to-[#08090b]"
        />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-40 -top-24 h-24 w-[28rem] -rotate-[38deg] bg-[#c7ff1a] opacity-25 blur-[46px]"
        />

        <div className="relative mx-auto grid max-w-7xl items-center gap-8 px-4 pb-12 pt-6 sm:px-6 sm:pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-12 lg:px-8 lg:py-14">
          <div className="overflow-hidden rounded-3xl border-2 border-[#c7ff1a] bg-[#111316] shadow-[0_0_40px_rgba(199,255,26,0.18)] lg:order-2">
            <img
              src={coverUrl}
              alt={
                event.coverImage?.alt ||
                content.title
              }
              className="aspect-[16/10] w-full object-cover"
            />
          </div>

          <div className="max-w-3xl lg:order-1">
            <CategoryBadge
              category={event.category}
              label={categoryT(CATEGORY_KEYS[event.category])}
              className="px-4 py-1.5 text-xs uppercase tracking-wide"
            />

            <h1 className="mt-5 text-4xl font-black leading-[1.05] tracking-[-0.04em] text-white sm:text-5xl lg:text-6xl">
              {content.title}
            </h1>

            {content.shortDescription && (
              <p className="mt-5 max-w-2xl text-base leading-7 text-white/75">
                {
                  content.shortDescription
                }
              </p>
            )}

            {/* Price-drop countdown up top, next to the current price
                (Cantina item 1); "Sales close in" once no drop is left. */}
            <HeroPriceCountdown
              tiers={
                serializedTiers
              }
              salesCloseAt={
                eventSalesCloseAt(
                  event,
                ).toISOString()
              }
              guarantee={
                PRICE_DROP_GUARANTEE_ENABLED
              }
            />

            <div className="mt-6 grid max-w-xl grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-white/10 bg-[#111316] px-4 py-3">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-white/80">
                  {t("when")}
                </p>

                <p className="mt-1 text-[15px] font-extrabold text-white">
                  {format.dateTime(
                    event.startsAt,
                    {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      timeZone:
                        event.timezone,
                    },
                  )}
                </p>

                <p className="text-sm text-white/65">
                  {format.dateTime(
                    event.startsAt,
                    {
                      timeStyle:
                        "short",
                      timeZone:
                        event.timezone,
                    },
                  )}
                  {event.endsAt &&
                    ` – ${format.dateTime(
                      event.endsAt,
                      {
                        timeStyle:
                          "short",
                        timeZone:
                          event.timezone,
                      },
                    )}`}
                </p>
              </div>

              <div className="min-w-0 rounded-2xl border border-white/10 bg-[#111316] px-4 py-3">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-white/80">
                  {t("where")}
                </p>

                <p className="mt-1 truncate text-[15px] font-extrabold text-white">
                  {event.location.venueName}
                </p>

                <p className="truncate text-sm text-white/65">
                  {event.location.city}
                </p>
              </div>
            </div>

            {event.minimumAge !==
              null && (
                <p className="mt-3 flex items-center gap-2 text-sm font-semibold text-white/70">
                  <Users
                    aria-hidden="true"
                    className="h-4 w-4 text-[#45dfff]"
                  />
                  {t(
                    "minimumAge",
                    {
                      age:
                        event.minimumAge,
                    },
                  )}
                </p>
              )}
          </div>
        </div>
      </section>

      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_420px] lg:px-8">
        <div>
          <section>
            <h2 className="text-2xl font-black tracking-[-0.02em] text-white">
              {t(
                "aboutEvent",
              )}
            </h2>

            <div className="mt-4 max-w-2xl whitespace-pre-line text-[15px] leading-7 text-white/75">
              {
                content.description
              }
            </div>
          </section>

          <section className="mt-10">
            <h2 className="text-2xl font-black tracking-[-0.02em] text-white">
              {t(
                "eventInformation",
              )}
            </h2>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <InformationRow
                icon={
                  CalendarDays
                }
                label={t(
                  "dateAndTime",
                )}
                value={format.dateTime(
                  event.startsAt,
                  {
                    dateStyle:
                      "full",

                    timeStyle:
                      "short",

                    timeZone:
                      event.timezone,
                  },
                )}
              />

              {event.doorsOpenAt && (
                <InformationRow
                  icon={Clock3}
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

              <InformationRow
                icon={MapPin}
                label={t(
                  "venue",
                )}
                value={[
                  event.location
                    .venueName,

                  event.location
                    .addressLine1,

                  event.location
                    .city,

                  event.location
                    .country,
                ]
                  .map(
                    (part) =>
                      part?.trim(),
                  )
                  // Skip empty parts and repeats, e.g. when the address
                  // line is just the venue name again.
                  .filter(
                    (part, index, parts): part is string =>
                      Boolean(part) &&
                      parts.findIndex(
                        (other) =>
                          other?.toLowerCase() ===
                          part?.toLowerCase(),
                      ) === index,
                  )
                  .join(", ")}
              />
            </div>
          </section>

          {galleryImages.length >
            0 && (
              <section className="mt-10">
                <h2 className="text-2xl font-black tracking-[-0.02em] text-white">
                  {t("gallery")}
                </h2>

                <div className="-mx-4 mt-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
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
                        className="aspect-[4/3] w-[70%] shrink-0 snap-start rounded-2xl object-cover sm:w-full"
                      />
                    ),
                  )}
                </div>
              </section>
            )}
        </div>

        <aside
          id="tickets"
          className="scroll-mt-24"
        >
          <div className="sticky top-24">
            <EventTicketSelector
              tiers={
                serializedTiers
              }
              initialTierId={
                requestedTierId
              }
              customerServiceFeeRateBps={
                customerServiceFeeRateBps
              }
              tockCredit={
                tockCredit
              }
            />

            {resaleLine &&
              (soldOut ? (
                <div className="mt-4 rounded-3xl border border-[#c7ff1a]/30 bg-[#111316] p-5">
                  <p className="text-sm font-semibold text-white/82">
                    {resaleLine}
                  </p>

                  <Link
                    href={resaleHref}
                    className="mt-4 inline-flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#c7ff1a] px-4 text-base font-black text-black transition hover:bg-[#d5ff52]"
                  >
                    <Repeat
                      aria-hidden="true"
                      className="h-5 w-5 shrink-0"
                    />
                    {t("tockTrade.soldOutButton")}
                  </Link>
                </div>
              ) : (
                <Link
                  href={resaleHref}
                  className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-[#45dfff]/30 bg-[#45dfff]/[0.06] px-4 py-3 text-sm font-bold text-[#45dfff] transition hover:border-[#45dfff]/60"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Repeat
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0"
                    />
                    {resaleLine}
                  </span>

                  <ArrowRight
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0"
                  />
                </Link>
              ))}

            <div className="mt-4 flex gap-3 rounded-2xl border border-white/5 bg-white/[0.02] p-4">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#c7ff1a]" />

              <p className="text-xs leading-5 text-white/75">
                {t(
                  "secureCheckout",
                )}
              </p>
            </div>
          </div>
        </aside>
      </div>
    </main>
  )
}

interface InformationRowProps {
  icon:
  typeof Ticket

  label: string
  value: string
}

function InformationRow({
  icon: Icon,
  label,
  value,
}: InformationRowProps) {
  return (
    <div className="flex gap-3 rounded-2xl border border-white/10 bg-[#111316] p-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#45dfff]/10 text-[#45dfff]">
        <Icon
          aria-hidden="true"
          className="h-[18px] w-[18px]"
        />
      </span>

      <div className="min-w-0">
        <p className="text-xs font-bold text-white/82">
          {label}
        </p>

        <p className="mt-0.5 text-[15px] font-bold leading-6 text-white">
          {value}
        </p>
      </div>
    </div>
  )
}
