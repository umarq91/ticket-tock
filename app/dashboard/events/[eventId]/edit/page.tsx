import { ShareEventBox } from "@/components/events/ShareEventBox"
import Link from "next/link"
import { EventSetupFrame } from "@/components/events/EventSetupFrame"
// app/dashboard/events/[eventId]/edit/page.tsx

import { EventReview } from "@/components/events/EventReview"

import type {
    Metadata,
} from "next"
import {
    notFound,
    redirect,
} from "next/navigation"
import {
    Types,
} from "mongoose"
import {
    getLocale,
    getTranslations,
} from "next-intl/server"

import {
    TicketTierManager,
} from "@/components/events/TicketTierManager"
import {
    requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
    dbConnect,
} from "@/lib/dbConnect"
import Event from "@/models/Event"
import TicketTier from "@/models/TicketTier"
import { EventImageUploader } from "@/components/events/EventImageUploader"
import { SubmitEventButton } from "@/components/promoter/SubmitEventButton"
import { getAllowedTicketCurrencies } from "@/lib/commerce/allowedTicketCurrencies"
import { CancelEventPanel } from "@/components/events/CancelEventPanel"
import { EditEventDatesPanel } from "@/components/events/EditEventDatesPanel"
import { ResaleSettingPanel } from "@/components/events/ResaleSettingPanel"
import { TicketsRemainingPanel } from "@/components/events/TicketsRemainingPanel"
import { resolvePromoterAccess } from "@/lib/team/access"
import { can } from "@/lib/team/permissions"
import { resolveTicketsRemainingDisplay } from "@/lib/events/ticketsRemaining"
import { TicketStagesPanel } from "@/components/events/TicketStagesPanel"
import { sortStages } from "@/lib/events/ticketStages"
import {
    isEventResaleSwitchedOn,
} from "@/lib/commerce/resaleRules"
import { RESALE_ENABLED } from "@/lib/features"
import PriceDropSchedule from "@/models/PriceDropSchedule"

export const dynamic =
    "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
    const t =
        await getTranslations(
            "EventTicketSetupPage",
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

interface EventEditPageProps {
    params: Promise<{
        eventId: string
    }>

    searchParams: Promise<{
        section?: string
    }>
}

export default async function EventEditPage({
    params,
    searchParams,
}: EventEditPageProps) {
    const [
        { eventId },
        { section },
        user,
        locale,
        t,
    ] = await Promise.all([
        params,
        searchParams,
        requireCurrentUser(),
        getLocale(),
        getTranslations(
            "EventTicketSetupPage",
        ),
    ])

    if (
        !Types.ObjectId.isValid(
            eventId,
        )
    ) {
        notFound()
    }

    await dbConnect()

    const event =
        await Event.findById(eventId)
            .select(
                [
                    "promoterId",
                    "slug",
                    "content",
                    "category",
                    "status",
                    "timezone",
                    "startsAt",
                    "endsAt",
                    "location",
                    "visibility",
                    "minimumAge",
                    "salesStartAt",
                    "salesEndAt",
                    "coverImage",
                    "galleryImages",
                    "rejectionReason",
                    "cancellationReason",
                    "cancellationRequestedAt",
                    "cancellationRequestReason",
                    "resaleEnabled",
                    "ticketStages",
                    "ticketsRemainingDisplay",
                    "ticketsRemainingLowThreshold",
                ].join(" "),
            )
            .lean()

    if (!event) {
        notFound()
    }

    // Admin, the owner, or a team member who may edit events (Cantina
    // item 6). What else they may do decides which panels show.
    const access =
        await resolvePromoterAccess({
            userId:
                user.id,
            promoterId:
                event.promoterId.toString(),
        })

    if (
        !access ||
        !can(
            access,
            "events.edit",
        )
    ) {
        redirect("/unauthorised")
    }

    // The public page shows an event while it's upcoming or still selling
    // (salesStillOpenFilter); once it's over, links to it would 404.
    const nowForPage =
        new Date()

    const publicPageOpen =
        event.status === "published" &&
        (
            event.startsAt > nowForPage ||
            Boolean(
                event.salesEndAt &&
                event.salesEndAt > nowForPage,
            )
        )

    // Ticket counts only for those who may see sales (Cantina item 6).
    const seesSales =
        can(
            access,
            "sales.view",
        )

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

    const eventContent =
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

    const eventTitle =
        eventContent?.title ??
        t("untitledEvent")

    const studio = await getTranslations("EventStudio")
    const review = await getTranslations("EventReview")

    const allowedTicketCurrencies =
        await getAllowedTicketCurrencies({
            promoterId:
                event.promoterId.toString(),
            eventCountryCode:
                event.location?.countryCode ??
                null,
        })

    return (
        <EventSetupFrame
            step={section === "review" ? 4 : section === "images" ? 3 : 2}
            live={event.status === "published"}
            title={section === "review" ? t("reviewTitle") : section === "images" ? studio("imagesTitle") : t("title")}
            description={eventTitle}
        >
                {/* Once live, celebrate it instead of showing the submit box. */}
                {section !== "review" && event.status === "published" && (
                    <section className="setup-panel relative mt-6 overflow-hidden rounded-md border-2 border-lime bg-surface p-6  sm:p-8">
                        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-16 h-20 w-[26rem] -rotate-[28deg] bg-lime opacity-20 blur-[50px]" />
                        <p className="relative text-xs font-black uppercase tracking-[0.2em] text-lime">{review("liveEyebrow")}</p>
                        <h2 className="relative mt-2 text-3xl font-black tracking-[-0.03em] text-white sm:text-4xl">{review("liveTitle")}</h2>
                        <p className="relative mt-3 max-w-2xl text-base leading-7 text-white/80">{review("liveDescription")}</p>
                        <ShareEventBox slug={event.slug} title={eventTitle} />
                        <div className="relative mt-6 flex flex-col gap-3 sm:flex-row">
                            {publicPageOpen && (
                                <Link href={`/events/${event.slug}`} className="inline-flex h-12 items-center justify-center rounded-md bg-lime px-7 text-sm font-black text-black transition hover:-translate-y-0.5">{review("viewEvent")}</Link>
                            )}
                            {section !== "images" && (
                                <Link href={`/dashboard/events/${eventId}/edit?section=images`} className="inline-flex h-12 items-center justify-center rounded-md border border-lime/60 px-7 text-sm font-black text-lime transition hover:border-lime">{review("editImages")}</Link>
                            )}
                            <Link href="/dashboard" className="inline-flex h-12 items-center justify-center rounded-md border border-danger/60 px-7 text-sm font-black text-danger transition hover:border-danger">{review("keepDraft")}</Link>
                        </div>
                    </section>
                )}

                {/* Nothing to submit once an event is cancelled or live. */}
                {section !== "review" && event.status !== "cancelled" && event.status !== "published" && <div className="setup-panel mt-6 rounded-md border border-white/10 bg-surface p-6">
                    <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
                        <div>
                            <p className="text-sm font-bold text-white">
                                {t(
                                    "submission.title",
                                )}
                            </p>

                            <p className="mt-2 max-w-xl text-xs leading-5 text-white/75">
                                {t(
                                    "submission.description",
                                )}
                            </p>
                        </div>

                        {/* Team members without publish rights leave
                            submitting to the owner (Cantina item 6). */}
                        {can(
                            access,
                            "events.publish",
                        ) ? (
                        <SubmitEventButton
                            eventId={
                                event._id.toString()
                            }
                            status={
                                event.status
                            }
                        />
                        ) : (
                            <p className="max-w-xs text-xs font-semibold leading-5 text-lime">
                                {t(
                                    "submission.ownerPublishes",
                                )}
                            </p>
                        )}
                    </div>

                    {event.status ===
                        "rejected" &&
                        event.rejectionReason && (
                            <div className="mt-5 rounded-md border border-red-400/15 bg-red-400/5 p-4">
                                <p className="text-sm font-semibold text-red-300">
                                    {t(
                                        "submission.rejectedTitle",
                                    )}
                                </p>

                                <p className="mt-2 whitespace-pre-line text-xs leading-5 text-white/78">
                                    {
                                        event.rejectionReason
                                    }
                                </p>
                            </div>
                        )}
                </div>}

                {section === "review" ? (
                    <EventReview
                        eventId={eventId}
                        event={event}
                        title={eventTitle}
                        summary={eventContent?.shortDescription ?? ""}
                        description={eventContent?.description ?? ""}
                        tiers={tiers.map(tier => {
                            const content = locale === "pt-BR"
                                ? tier.content?.pt ?? tier.content?.es ?? tier.content?.en
                                : locale === "en"
                                    ? tier.content?.en ?? tier.content?.es ?? tier.content?.pt
                                    : tier.content?.es ?? tier.content?.en ?? tier.content?.pt
                            const schedule = scheduleMap.get(tier._id.toString())
                            return {
                                id: tier._id.toString(),
                                name: content?.name ?? t("unnamedTier"),
                                currency: tier.currency,
                                originalPrice: tier.originalPrice,
                                minimumPrice: tier.minimumPrice,
                                totalQuantity: tier.totalQuantity,
                                minimumPurchase: tier.minimumPurchase,
                                maximumPurchase: tier.maximumPurchase,
                                strategy: schedule?.strategy ?? "fixed_price",
                                startAt: schedule?.startAt ?? null,
                                endAt: schedule?.endAt ?? null,
                            }
                        })}
                    />
                ) : section === "images" ? (
                    <EventImageUploader
                        eventId={eventId}
                        liveSlug={
                            event.status === "published"
                                ? event.slug
                                : null
                        }
                        livePageOpen={publicPageOpen}
                        initialCover={
                            event.coverImage
                                ? {
                                    key:
                                        event.coverImage.key,
                                    url:
                                        event.coverImage.url,
                                    alt:
                                        event.coverImage.alt,
                                }
                                : null
                        }
                        initialGallery={
                            event.galleryImages.map(
                                (image) => ({
                                    key: image.key,
                                    url: image.url,
                                    alt: image.alt,
                                }),
                            )
                        }
                    />
                ) : (
                    <>
                    {/* How prices work, above the ticket types it shapes. */}
                    {event.status !== "cancelled" && (
                    <TicketStagesPanel
                        eventId={eventId}
                        ticketStages={event.ticketStages === true}
                    />
                    )}
                    <TicketTierManager
                        eventId={eventId}
                        ticketStages={
                            event.ticketStages === true
                        }
                        stageNumbers={Object.fromEntries(
                            sortStages(tiers).map((tier, index) => [
                                tier._id.toString(),
                                index + 1,
                            ]),
                        )}
                        hasCoverImage={
                            Boolean(event.coverImage)
                        }
                        allowedCurrencies={
                            allowedTicketCurrencies.currencies
                        }
                        currencySource={
                            allowedTicketCurrencies.source
                        }
                        eventCategory={
                            event.category
                        }
                        eventStatus={
                            event.status
                        }
                        timezone={
                            event.timezone
                        }
                        salesStartAt={
                            event.salesStartAt?.toISOString() ??
                            null
                        }
                        salesEndAt={
                            event.salesEndAt?.toISOString() ??
                            null
                        }
                        eventStartsAt={
                            event.startsAt.toISOString()
                        }
                        initialTiers={tiers.map(
                            (tier) => {
                                const content =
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

                                return {
                                    id:
                                        tier._id.toString(),

                                    name:
                                        content?.name ??
                                        t("unnamedTier"),

                                    description:
                                        content?.description ??
                                        "",

                                    currency:
                                        tier.currency,

                                    originalPrice:
                                        tier.originalPrice,

                                    currentPrice:
                                        tier.currentPrice,

                                    minimumPrice:
                                        tier.minimumPrice,

                                    platformCommissionRateBps:
                                        tier
                                            .platformCommissionRateBps,

                                    totalQuantity:
                                        tier.totalQuantity,

                                    soldQuantity:
                                        seesSales

                                          ? tier.soldQuantity

                                          : 0,

                                    reservedQuantity:
                                        seesSales

                                          ? tier.reservedQuantity

                                          : 0,

                                    minimumPurchase:
                                        tier.minimumPurchase,

                                    maximumPurchase:
                                        tier.maximumPurchase,

                                    salesStartAt:
                                        tier.salesStartAt
                                            ?.toISOString() ??
                                        null,

                                    salesEndAt:
                                        tier.salesEndAt
                                            ?.toISOString() ??
                                        null,

                                    displayOrder:
                                        tier.displayOrder,

                                    status:
                                        tier.status,

                                    pricingStrategy:
                                        schedule?.strategy ??
                                        "fixed_price",

                                    pricingStartAt:
                                        schedule?.startAt
                                            ?.toISOString() ??
                                        null,

                                    pricingEndAt:
                                        schedule?.endAt
                                            ?.toISOString() ??
                                        null,
                                }
                            },
                        )}
                    />
                    </>
                )}

                {/* While a new event is still being set up (draft), the dates
                    were just chosen on the first step, so the dates panel only
                    appears on the final review step and the cancel panel not at
                    all. That keeps "Next" as the last thing on each setup step. */}
                {/* Hidden while a cancellation request waits for an admin. */}
                {/* Not on the review step: that's the last screen of setup, so
                    nothing sits below the publish box. Dates can be changed
                    from the other steps or the event's manage page. */}
                {!event.cancellationRequestedAt &&
                    section !== "review" &&
                    event.status !== "draft" && (
                <EditEventDatesPanel
                    eventId={eventId}
                    status={event.status}
                    timezone={event.timezone}
                    startsAt={event.startsAt.toISOString()}
                    endsAt={event.endsAt?.toISOString() ?? null}
                    salesStartAt={event.salesStartAt?.toISOString() ?? null}
                    salesEndAt={event.salesEndAt?.toISOString() ?? null}
                />
                )}

                {/* Market switch: only once the Market is live (or on the
                    test site), and not during first-time setup. */}
                {RESALE_ENABLED &&
                    section !== "review" &&
                    event.status !== "draft" &&
                    event.status !== "cancelled" && (
                <ResaleSettingPanel
                    eventId={eventId}
                    resaleEnabled={isEventResaleSwitchedOn(
                        event.resaleEnabled,
                    )}
                />
                )}

                {/* Show or hide tickets left (Cantina item 5). Not during
                    first-time setup: it was chosen when the event was
                    created, and "Next" stays the last thing on each step. */}
                {section !== "review" &&
                    event.status !== "draft" &&
                    event.status !== "cancelled" && (
                <TicketsRemainingPanel
                    eventId={eventId}
                    display={resolveTicketsRemainingDisplay(event)}
                    lowThreshold={
                        event.ticketsRemainingLowThreshold ?? null
                    }
                />
                )}

                {section !== "review" &&
                    can(
                        access,
                        "refunds.manage",
                    ) && (
                <CancelEventPanel
                    eventId={eventId}
                    eventTitle={eventTitle}
                    status={event.status}
                    cancellationReason={
                        event.cancellationReason
                    }
                    isAdmin={
                        user.role === "admin"
                    }
                    cancellationRequest={
                        event.cancellationRequestedAt
                            ? {
                                requestedAt:
                                    event.cancellationRequestedAt.toISOString(),
                                reason:
                                    event.cancellationRequestReason ?? "",
                            }
                            : null
                    }
                />
                )}
        </EventSetupFrame>
    )
}