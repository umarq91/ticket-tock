// app/dashboard/page.tsx

import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import {
  ArrowRight,
  ArrowRightLeft,
  BadgeCheck,
  CalendarDays,
  Clock3,
  Eye,
  Inbox,
  LifeBuoy,
  Pencil,
  Plus,
  ScanLine,
  RotateCcw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Ticket,
  Users,
} from "lucide-react"
import {
  getLocale,
  getTranslations,
} from "next-intl/server"
import {
  useFormatter,
  useTranslations,
} from "next-intl"

import { VerificationWelcome } from "@/components/account/VerificationWelcome"

import { PromoterFirstEvent } from "@/components/account/PromoterDashboardIntro"

import TicketModel from "@/models/Ticket"

import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import User from "@/models/User"
import { dbConnect } from "@/lib/dbConnect"
import Event from "@/models/Event"
import {
  getCustomerTicketStats,
  type CustomerTicketStats,
} from "@/lib/tickets/customerTicketStats"
import { DeleteEventButton } from "@/components/events/DeleteEventButton"
import { TicketCountdown } from "@/components/tickets/TicketCountdown"
import {
  loadPromoterHome,
  type PromoterEventSummary,
  type PromoterHome,
} from "@/lib/dashboard/loadPromoterHome"
import { toMajorUnits } from "@/lib/pricing/currencyUnits"
import SupportTicket from "@/models/SupportTicket"
import { refundsToReview } from "@/lib/commerce/approvedRefund"
import {
  EXTERNAL_RESALE_ENABLED,
  PRIMARY_TICKETING_ENABLED,
  PRICE_DROP_GUARANTEE_ENABLED,
  RESALE_ENABLED,
} from "@/lib/features"
import { Handoff, Magnetic, ShowMore, VelocityTilt } from "@/components/motion"
import { TockCreditCard } from "@/components/account/TockCreditCard"
import { getTockCreditBalance } from "@/lib/pricing/priceDropGuarantee"
import { getLastTockCreditUse } from "@/lib/pricing/tockCreditSpending"
import {
  getWebActingPromoter,
} from "@/lib/team/context"
import {
  can,
} from "@/lib/team/permissions"
import {
  redactPromoterHome,
} from "@/lib/team/redact"
import {
  listPendingInvites,
} from "@/lib/team/manage"
import {
  listTeamsForUser,
} from "@/lib/team/access"
import {
  TeamInviteBanner,
} from "@/components/team/TeamInviteBanner"
import {
  TeamSwitcher,
} from "@/components/team/TeamSwitcher"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations("Dashboard")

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


// Team bar on top (Cantina item 6): team switcher for people on more than
// one team, and "You're invited to join …" for open invites.
export default async function DashboardPage() {
  const user =
    await requireCurrentUser()

  if (!PRIMARY_TICKETING_ENABLED) {
    if (user.role === "admin") redirect("/dashboard/admin/tocktrade")
    if (user.role === "rep") redirect("/dashboard/support")
    redirect("/resale/other-app-tickets")
  }

  const [
    acting,
    invites,
    teams,
  ] = await Promise.all([
    getWebActingPromoter(
      user.id,
      {
        strict: false,
      },
    ),
    user.emailVerified
      ? listPendingInvites(
        user.email,
      )
      : Promise.resolve([]),
    listTeamsForUser(
      user.id,
    ),
  ])

  return (
    <>
      {/* Always offered to people on a team, so a customer can switch
          between their own view and the team's. */}
      {teams.length > 0 && (
        <div className="tt-stage">
          <TeamSwitcher
            teams={teams}
            currentPromoterId={
              acting &&
              !(
                acting.access.isOwner &&
                !teams.some(
                  (team) => team.isOwner,
                )
              )
                ? acting.access.promoterId
                : "personal"
            }
          />
        </div>
      )}

      {invites.length > 0 && (
        <div className="tt-stage">
          <TeamInviteBanner
            invites={invites}
          />
        </div>
      )}

      <DashboardContent />
    </>
  )
}

async function DashboardContent() {
  const user =
    await requireCurrentUser()

  if (
    !user.emailVerified &&
    user.role !== "admin" &&
    user.role !== "rep"
  ) {
    return (
      <EmailVerificationRequiredDashboard
        name={user.name}
        email={user.email}
        isPromoter={user.role === "promoter"}
      />
    )
  }

  if (user.role === "admin") {
    await dbConnect()

    const [
      totalUsers,
      pendingPromoters,
      publishedEvents,
      ticketsSold,
      openSupportTickets,
      pendingRefunds,
      cancellationRequests,
    ] = await Promise.all([
      User.countDocuments({
        accountStatus: "active",
      }),

      User.countDocuments({
        role: "promoter",
        promoterStatus:
          "pending",
        accountStatus:
          "active",
      }),

      Event.countDocuments({
        status: "published",
      }),

      TicketModel.countDocuments({
        status: {
          $in: [
            "active",
            "used",
            "refund_pending",
            "refunded",
            "disputed",
          ],
        },
      }),

      SupportTicket.countDocuments({
        status: {
          $nin: [
            "resolved",
            "closed",
          ],
        },
      }),

      refundsToReview().then(refunds => refunds.length),

      // Promoters waiting for approval to cancel an event with sales.
      Event.countDocuments({
        cancellationRequestedAt: {
          $ne: null,
        },
        status: {
          $ne: "cancelled",
        },
      }),
    ])

    // Admins who create their own events see them here too.
    const home =
      await loadPromoterHome(
        user.id,
        await getLocale(),
      )

    return (
      <AdminDashboard
        name={user.name}
        home={home}
        stats={{
          totalUsers,
          pendingPromoters,
          publishedEvents,
          ticketsSold,
          openSupportTickets,
          pendingRefunds,
          cancellationRequests,
        }}
      />
    )
  }

  if (user.role === "rep") {
    await dbConnect()

    const [
      openTickets,
      unreadTickets,
    ] = await Promise.all([
      SupportTicket.countDocuments({
        status: {
          $nin: [
            "resolved",
            "closed",
          ],
        },
      }),

      SupportTicket.countDocuments({
        staffUnread: true,

        status: {
          $nin: [
            "resolved",
            "closed",
          ],
        },
      }),
    ])

    return (
      <RepDashboard
        name={
          user.name
        }
        stats={{
          openTickets,
          unreadTickets,
        }}
      />
    )
  }

  // Acting for someone else's team (Cantina item 6): that team's events,
  // with what this person may not see removed.
  const acting =
    await getWebActingPromoter(
      user.id,
      {
        strict: false,
      },
    )

  if (
    acting &&
    !acting.access.isOwner
  ) {
    const team =
      acting.teams.find(
        (choice) =>
          choice.promoterId ===
          acting.access.promoterId,
      )

    const home =
      redactPromoterHome(
        await loadPromoterHome(
          acting.access.promoterId,
          await getLocale(),
        ),
        acting.access,
      )

    return (
      <PromoterDashboard
        name={user.name}
        {...home}
        team={{
          name:
            team?.name ?? "",
          canCreate:
            can(
              acting.access,
              "events.create",
            ),
          canScan:
            can(
              acting.access,
              "checkin.scan",
            ),
          canManageTeam:
            can(
              acting.access,
              "team.manage",
            ),
          canEdit:
            can(
              acting.access,
              "events.edit",
            ),
        }}
      />
    )
  }

  if (user.role === "promoter") {
    if (
      user.promoterStatus !==
      "approved"
    ) {
      return (
        <PendingPromoterDashboard
          name={user.name}
          status={
            user.promoterStatus
          }
        />
      )
    }

    const home =
      await loadPromoterHome(
        user.id,
        await getLocale(),
      )

    return (
      <PromoterDashboard
        name={user.name}
        {...home}
      />
    )
  }

  // Real numbers, the same way the app's dashboard counts them: tickets
  // for events that are over don't count (they're in My tickets → Past).
  const [stats, tockCredit, tockCreditLastUsedAt] =
    await Promise.all([
      getCustomerTicketStats(
        user.id,
      ),
      // TockCredit from the price-drop guarantee: shown here, where
      // customers look first (also on Account settings).
      getTockCreditBalance(
        user.id,
      ).catch(
        () => [],
      ),
      getLastTockCreditUse(
        user.id,
      ).catch(
        () => null,
      ),
    ])

  return (
    <CustomerDashboard
      name={user.name}
      stats={stats}
      credit={
        PRICE_DROP_GUARANTEE_ENABLED ||
        tockCredit.length > 0 ? (
          <TockCreditCard
            balances={tockCredit}
            lastUsedAt={tockCreditLastUsedAt}
          />
        ) : null
      }
    />
  )
}

function DashboardHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-lime">
          {eyebrow}
        </p>

        <h1 className="tt-display mt-3 text-3xl tracking-tight text-white sm:text-4xl">
          {title}
        </h1>

        <p className="mt-3 max-w-2xl text-base leading-7 text-white/85">
          {description}
        </p>
      </div>

      {action}
    </div>
  )
}

function CustomerDashboard({
  name,
  stats,
  credit,
}: {
  name: string
  credit: React.ReactNode
  stats: CustomerTicketStats
}) {
  const t =
    useTranslations("Dashboard")

  const format =
    useFormatter()

  // "Sat 13 Dec" in the event's own time zone.
  const nextDate =
    stats.nextEvent
      ? format.dateTime(
        new Date(stats.nextEvent.startsAt),
        {
          weekday: "short",
          day: "numeric",
          month: "short",
          timeZone:
            stats.nextEvent.timezone,
        },
      )
      : null

  const firstName =
    name.trim().split(/\s+/)[0] ||
    name

  // Same look as the promoter dashboard: big greeting, lime line, glow.
  return (
    <div className="relative min-h-[calc(100vh-4rem)] overflow-hidden tt-stage">
      <Handoff className="relative mx-auto max-w-6xl px-4 py-9 sm:px-6 sm:py-12 lg:px-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-lime">
              {t("customer.eyebrow")}
            </p>

            <h1 className="tt-display mt-3 text-4xl leading-[1.05] tracking-[-0.04em] text-white sm:text-5xl">
              {t("promoter.home.hey", {
                name: firstName,
              })}
              <br />
              <span className="text-lime">
                {stats.activeTickets > 0
                  ? t("customer.highlightReady")
                  : t("customer.highlightEmpty")}
              </span>
            </h1>

            <p className="mt-4 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">
              {t("customer.description")}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Magnetic>
              <Link
                href="/events"
                className="tt-primary gap-2"
              >
                {t("customer.browseEvents")}
                <ArrowRight aria-hidden="true" className="h-[18px] w-[18px]" />
              </Link>
            </Magnetic>

            <Link
              href="/tickets"
              className="inline-flex h-12 items-center gap-2 rounded-md border border-[#2b3036] px-5 text-[15px] font-extrabold text-white transition hover:border-white/40"
            >
              <Ticket aria-hidden="true" className="h-[18px] w-[18px] text-lime" />
              {t("customer.ready.action")}
            </Link>
          </div>
        </div>

      {/* Ticket stubs you can tap: each opens the page behind its number. */}
      <div className="tt-stagger mt-10 grid gap-4 sm:grid-cols-3 sm:gap-5">
        <TicketStub
          href="/tickets"
          icon={Ticket}
          tone="lime"
          tag={t("customer.stubs.admitOne")}
          value={stats.activeTickets}
          label={t("customer.stats.activeTickets")}
          action={t("customer.stubs.showQr")}
        />
        <TicketStub
          href="/tickets"
          icon={CalendarDays}
          tone="cyan"
          tag={
            nextDate
              ? t("customer.stubs.next", {
                date: nextDate,
              })
              : t("customer.stubs.nothingBooked")
          }
          value={stats.upcomingEvents}
          label={t("customer.stats.upcomingEvents")}
          action={t("customer.stubs.seeComing")}
        />
        <TicketStub
          // TicketTock tickets are listed and unlisted on My tickets. Someone
          // only selling tickets from other apps goes to TockTrade, where
          // those show as "This is your listing".
          href={
            stats.listedFromOtherApps > 0 &&
            stats.listedForResale ===
            stats.listedFromOtherApps
              ? "/resale"
              : "/tickets"
          }
          icon={ArrowRightLeft}
          tone="pink"
          tag="TockTrade"
          value={stats.listedForResale}
          label={t("customer.stats.listedForResale")}
          action={
            stats.listedForResale > 0
              ? t("customer.stubs.manageListings")
              : RESALE_ENABLED
                ? t("customer.stubs.sellTicket")
                : t("customer.stubs.seeTickets")
          }
        />
      </div>

      {credit}

      {stats.activeTickets > 0 ? (
        <div className="tt-card mt-8 flex flex-col gap-5 !border-lime/30 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="flex items-start gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-lime/15 text-lime">
              <Ticket aria-hidden="true" className="h-6 w-6" />
            </span>
            <div>
              <h2 className="text-2xl font-black tracking-[-0.02em] text-white">
                {t("customer.ready.title", { count: stats.activeTickets })}
              </h2>
              <p className="mt-1 text-base leading-7 text-white/85">
                {t("customer.ready.description")}
              </p>
            </div>
          </div>
          <Link
            href="/tickets"
            className="tt-primary shrink-0 gap-2"
          >
            {t("customer.ready.action")}
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <EmptyState
          icon={Ticket}
          title={t("customer.empty.title")}
          description={t("customer.empty.description")}
          href="/events"
          action={t("customer.empty.action")}
        />
      )}
      </Handoff>
    </div>
  )
}

function PromoterDashboard({
  name,
  events,
  stats,
  nextUpId,
  upcomingCount,
  team,
}: PromoterHome & {
  name: string
  // Set when acting for someone else's team (Cantina item 6): the team's
  // name and what this person may do there.
  team?: {
    name: string
    canCreate: boolean
    canScan: boolean
    canManageTeam: boolean
    canEdit: boolean
  }
}) {
  const t =
    useTranslations(
      "Dashboard",
    )

  const firstName =
    name.trim().split(/\s+/)[0] ||
    name

  return (
    <div className="relative min-h-[calc(100vh-4rem)] overflow-hidden tt-stage">
      <Handoff className="relative mx-auto max-w-6xl px-4 py-9 sm:px-6 sm:py-12 lg:px-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-lime">
              {team
                ? t("promoter.team.eyebrow", {
                  team: team.name,
                })
                : t("promoter.eyebrow")}
            </p>

            <h1 className="tt-display mt-3 text-4xl leading-[1.05] tracking-[-0.04em] text-white sm:text-5xl">
              {t("promoter.home.hey", {
                name: firstName,
              })}
              <br />
              <span className="text-lime">
                {upcomingCount > 0
                  ? t("promoter.home.onTheClock", {
                    count: upcomingCount,
                  })
                  : t("promoter.home.nothingYet")}
              </span>
            </h1>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {(!team || team.canCreate) && (
            <Magnetic>
              <Link
                href="/dashboard/events/new"
                className="tt-primary gap-2"
              >
                <Plus
                  aria-hidden="true"
                  className="h-[18px] w-[18px]"
                />
                {t("promoter.createEvent")}
              </Link>
            </Magnetic>
            )}

            {(!team || team.canScan) && (
            <Link
              href="/dashboard/check-in"
              className="inline-flex h-12 items-center gap-2 rounded-md border border-[#2b3036] px-5 text-[15px] font-extrabold text-white transition hover:border-white/40"
            >
              <ScanLine
                aria-hidden="true"
                className="h-[18px] w-[18px] text-lime"
              />
              {t("promoter.home.scanTickets")}
            </Link>
            )}

            {(!team || team.canManageTeam) && (
            <Link
              href="/dashboard/team"
              className="inline-flex h-12 items-center gap-2 rounded-md border border-[#2b3036] px-5 text-[15px] font-extrabold text-white transition hover:border-white/40"
            >
              <Users
                aria-hidden="true"
                className="h-[18px] w-[18px] text-danger"
              />
              {t("promoter.team.button")}
            </Link>
            )}
          </div>
        </div>

        <PromoterHomeContent
          events={events}
          stats={stats}
          nextUpId={nextUpId}
          upcomingCount={upcomingCount}
          showFirstEvent
          canEdit={!team || team.canEdit}
        />
      </Handoff>
    </div>
  )
}

function PromoterHomeContent({
  events,
  stats,
  nextUpId,
  upcomingCount,
  showFirstEvent = false,
  canEdit = true,
}: PromoterHome & {
  showFirstEvent?: boolean
  // False for team members who may not edit events: no Manage or Delete
  // (the event page needs "Edit events"), only View.
  canEdit?: boolean
}) {

  const t =
    useTranslations(
      "Dashboard",
    )

  const format =
    useFormatter()

  function money(
    amount: number,
    currency: string,
  ) {
    const code =
      currency.toUpperCase()

    return format.number(
      toMajorUnits(amount, code),
      {
        style:
          "currency",
        currencyDisplay:
          "code",
        currency: code,
        notation:
          "compact",
        maximumFractionDigits: 1,
      },
    )
  }

  const formattedGrossSales =
    stats.grossSales.length > 0
      ? stats.grossSales
        .map((summary) =>
          money(
            summary.amount,
            summary.currency,
          ),
        )
        .join(" · ")
      : "—"


  const nextUp =
    events.find(
      (event) =>
        event.id === nextUpId,
    ) ?? null

  const soldShare = (
    event: PromoterEventSummary,
  ) =>
    event.totalQuantity > 0
      ? Math.min(
        100,
        Math.round(
          (event.soldQuantity /
            event.totalQuantity) *
          100,
        ),
      )
      : 0

  const statusTone: Record<string, string> = {
    published:
      "lime",
    pending_review:
      "warning",
    cancelled:
      "danger",
    rejected:
      "danger",
  }

  return (
    <>
        <div className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <HomeStat
            label={t("promoter.stats.ticketsSold")}
            value={format.number(
              stats.ticketsSold,
            )}
            valueClass="text-lime"
          />

          <HomeStat
            label={t("promoter.stats.grossSales")}
            value={formattedGrossSales}
          />

          <HomeStat
            label={t("promoter.home.upcomingShows")}
            value={format.number(
              upcomingCount,
            )}
            valueClass="text-lime"
          />

          <HomeStat
            label={t("promoter.home.priceDrops")}
            value={format.number(
              stats.priceDropsRunning,
            )}
            valueClass="text-danger"
            hint={
              stats.nextPriceDropAt
                ? t("promoter.home.nextDrop", {
                  time: format.relativeTime(
                    new Date(
                      stats.nextPriceDropAt,
                    ),
                  ),
                })
                : undefined
            }
          />
        </div>

        {events.length === 0 ? (
          showFirstEvent ? <PromoterFirstEvent /> : null
        ) : (
          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
            {nextUp ? (
              <article className="overflow-hidden rounded-md border-2 border-lime bg-surface ">
                <div className="relative h-36 overflow-hidden bg-[#0c0e10]">
                  {nextUp.image ? (
                    <img
                      src={nextUp.image}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="absolute -left-10 top-12 h-6 w-[140%] -rotate-[20deg] bg-lime opacity-80 blur-[10px]"
                    />
                  )}

                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-surface to-transparent"
                  />

                  <span className="absolute left-3.5 top-3.5 inline-flex h-7 items-center gap-1.5 rounded-md bg-black px-3 text-xs font-extrabold uppercase text-lime">
                    <span className="h-1.5 w-1.5 rounded-md bg-lime" />
                    {t("promoter.home.nextUp")}
                  </span>

                  <h2 className="absolute inset-x-3.5 bottom-3 truncate text-2xl font-black tracking-[-0.03em] text-white">
                    {nextUp.title}
                  </h2>
                </div>

                <div className="space-y-4 p-4">
                  <TicketCountdown
                    target={nextUp.startsAt}
                  />

                  <div>
                    <div className="flex justify-between text-sm font-bold text-white">
                      <span>
                        {t("promoter.home.soldOf", {
                          sold: nextUp.soldQuantity,
                          total: nextUp.totalQuantity,
                        })}
                      </span>
                      <span className="text-lime">
                        {soldShare(nextUp)}%
                      </span>
                    </div>

                    <div className="mt-1.5 h-2.5 overflow-hidden rounded-md bg-white/10">
                      <div
                        className="h-full rounded-md bg-lime"
                        style={{
                          width: `${soldShare(nextUp)}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div className={`grid gap-2.5 ${canEdit ? "grid-cols-2" : "grid-cols-1"}`}>
                    {canEdit && (
                    <Link
                      href={`/dashboard/events/${nextUp.id}/edit?section=tickets`}
                      className="inline-flex h-11 items-center justify-center rounded-md bg-lime text-sm font-black text-black transition hover:bg-[#d5ff52]"
                    >
                      {t("promoter.events.manage")}
                    </Link>
                    )}

                    <Link
                      href={`/events/${nextUp.slug}`}
                      className="inline-flex h-11 items-center justify-center rounded-md border border-[#2b3036] text-sm font-extrabold text-white transition hover:border-white/40"
                    >
                      {t("promoter.home.viewPage")}
                    </Link>
                  </div>
                </div>
              </article>
            ) : (
              <article className="flex flex-col justify-center rounded-md border border-dashed border-white/15 p-6 text-center">
                <p className="text-lg font-black text-white">
                  {t("promoter.home.noUpcomingTitle")}
                </p>
                <p className="mt-1 text-sm text-white/60">
                  {t("promoter.home.noUpcomingDescription")}
                </p>
              </article>
            )}

            <section className="tt-card min-w-0 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-black tracking-[-0.02em] text-white">
                  {t("promoter.events.title")}
                </h2>

                <span className="rounded-md bg-white/5 px-3 py-1 text-xs font-bold text-white/60">
                  {t("promoter.events.count", {
                    count: events.length,
                  })}
                </span>
              </div>

              <ShowMore as="ul" limit={6} className="mt-3 divide-y divide-white/[0.06]">
                {events.map((event) => (
                  <li
                    key={event.id}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      {event.image ? (
                        <img
                          src={event.image}
                          alt=""
                          className="h-12 w-12 shrink-0 rounded-md object-cover"
                        />
                      ) : (
                        <div className="h-12 w-12 shrink-0 rounded-md bg-white/5" />
                      )}

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate font-extrabold text-white">
                            {event.title}
                          </p>

                          <span
                            className="tt-chip"
                            data-tone={
                              event.ended &&
                                event.status === "published"
                                ? undefined
                                : event.priceDropActive &&
                                event.status === "published"
                                ? "danger"
                                : statusTone[event.status]
                            }
                          >
                            {event.ended &&
                              event.status === "published"
                              ? t("promoter.home.ended")
                              : event.priceDropActive &&
                              event.status === "published"
                              ? t("promoter.home.priceDropping")
                              : t.has(
                                `promoter.statuses.${event.status}`,
                              )
                                ? t(
                                  `promoter.statuses.${event.status}`,
                                )
                                : event.status}
                          </span>
                        </div>

                        <p className="mt-0.5 truncate text-xs text-white/82">
                          {format.dateTime(
                            new Date(event.startsAt),
                            {
                              weekday: "short",
                              day: "numeric",
                              month: "short",
                              timeZone:
                                event.timezone,
                            },
                          )}
                          {" · "}
                          {event.venueName}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 sm:w-44">
                      <div className="flex-1">
                        <div className="h-1.5 overflow-hidden rounded-md bg-white/10">
                          <div
                            className={`h-full rounded-full ${
                              event.priceDropActive
                                ? "bg-danger"
                                : "bg-lime"
                            }`}
                            style={{
                              width: `${soldShare(event)}%`,
                            }}
                          />
                        </div>
                        <p className="mt-1 text-xs text-white/82">
                          {event.totalQuantity > 0
                            ? `${event.soldQuantity} / ${event.totalQuantity}`
                            : t("promoter.home.notOnSale")}
                        </p>
                      </div>

                      <p className="tt-mono w-24 text-right text-sm font-extrabold tabular-nums text-white">
                        {event.grossSales
                          ? money(
                            event.grossSales.amount,
                            event.grossSales.currency,
                          )
                          : "—"}
                      </p>
                    </div>

                    <div className="flex shrink-0 gap-2">
                      {canEdit && (
                      <Link
                        href={`/dashboard/events/${event.id}/edit?section=tickets`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-lime px-3.5 text-xs font-black text-black transition hover:bg-[#d5ff52]"
                      >
                        <Pencil
                          aria-hidden="true"
                          className="h-3.5 w-3.5"
                        />
                        {event.status === "draft" ||
                          event.status === "rejected"
                          ? t("promoter.events.edit")
                          : t("promoter.events.manage")}
                      </Link>
                      )}

                      {/* Ended events have no public page any more. */}
                      {event.status === "published" &&
                        !event.ended && (
                        <Link
                          href={`/events/${event.slug}`}
                          aria-label={t("promoter.home.viewPage")}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-white/15 text-white transition hover:border-white/40"
                        >
                          <Eye
                            aria-hidden="true"
                            className="h-4 w-4"
                          />
                        </Link>
                      )}

                      {canEdit &&
                        event.deletable && (
                        <DeleteEventButton
                          eventId={event.id}
                          eventTitle={event.title}
                        />
                      )}
                    </div>
                  </li>
                ))}
              </ShowMore>
            </section>
          </div>
        )}
    </>
  )
}

function HomeStat({
  label,
  value,
  valueClass = "text-white",
  hint,
}: {
  label: string
  value: string
  valueClass?: string
  hint?: string
}) {
  return (
    <div className="tt-card min-w-0 p-4 sm:p-5">
      <p className="text-xs font-bold text-white/60 sm:text-sm">
        {label}
      </p>

      <p className={`tt-stat-value mt-1 break-words text-2xl sm:text-3xl ${valueClass}`}>
        {value}
      </p>

      {hint && (
        <p className="mt-0.5 text-xs font-semibold text-white/60">
          {hint}
        </p>
      )}
    </div>
  )
}

function RepDashboard({
  name,
  stats,
}: {
  name: string

  stats: {
    openTickets: number
    unreadTickets: number
  }
}) {
  const t =
    useTranslations(
      "Dashboard",
    )

  const format =
    useFormatter()

  return (
    <DashboardContainer>
      <DashboardHeader
        eyebrow={
          t(
            "rep.eyebrow",
          )
        }
        title={
          t(
            "rep.welcome",
            {
              name,
            },
          )
        }
        description={
          t(
            "rep.description",
          )
        }
        action={
          <Link
            href="/dashboard/support"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-lime px-5 text-sm font-bold text-black transition hover:bg-[#d5ff52]"
          >
            <LifeBuoy className="h-4 w-4" />

            {t(
              "rep.openQueue",
            )}
          </Link>
        }
      />

      <StatsGrid>
        <StatCard
          icon={
            LifeBuoy
          }
          label={
            t(
              "rep.stats.openTickets",
            )
          }
          value={
            format.number(
              stats.openTickets,
            )
          }
        />

        <StatCard
          icon={
            Inbox
          }
          label={
            t(
              "rep.stats.unreadTickets",
            )
          }
          value={
            format.number(
              stats.unreadTickets,
            )
          }
        />
      </StatsGrid>

      <Link
        href="/dashboard/support"
        className="mt-10 flex items-center justify-between rounded-md border border-white/10 bg-surface p-6 transition hover:border-lime/30"
      >
        <div>
          <p className="font-bold text-white">
            {t(
              "rep.queue.title",
            )}
          </p>

          <p className="mt-2 text-sm text-white/75">
            {t(
              "rep.queue.description",
            )}
          </p>
        </div>

        <ArrowRight className="h-5 w-5 text-lime" />
      </Link>
    </DashboardContainer>
  )
}

function EmailVerificationRequiredDashboard(props: {
  name: string
  email: string
  isPromoter: boolean
}) {
  return (
    <DashboardContainer>
      <VerificationWelcome {...props} />
    </DashboardContainer>
  )
}

function PendingPromoterDashboard({
  name,
  status,
}: {
  name: string
  status: string
}) {
  const t =
    useTranslations("Dashboard")

  const rejected =
    status === "rejected"

  return (
    <DashboardContainer>
      <DashboardHeader
        eyebrow={
          t(
            "pendingPromoter.eyebrow",
          )
        }
        title={
          t(
            "pendingPromoter.greeting",
            {
              name,
            },
          )
        }
        description={
          t(
            "pendingPromoter.description",
          )
        }
      />

      <div
        className={
          rejected
            ? "mt-10 rounded-md border border-danger/35 bg-surface p-7 sm:p-10"
            : "mt-10 rounded-md border border-lime/30 bg-surface p-7 sm:p-10"
        }
      >
        <span
          className={
            rejected
              ? "flex h-14 w-14 items-center justify-center rounded-md bg-danger/15 text-danger"
              : "flex h-14 w-14 items-center justify-center rounded-md bg-lime/15 text-lime"
          }
        >
          {rejected ? (
            <ShieldCheck
              aria-hidden="true"
              className="h-7 w-7"
            />
          ) : (
            <Clock3
              aria-hidden="true"
              className="h-7 w-7"
            />
          )}
        </span>

        <h2 className="mt-6 text-2xl font-bold text-white">
          {rejected
            ? t(
              "pendingPromoter.rejected.title",
            )
            : t(
              "pendingPromoter.pending.title",
            )}
        </h2>

        <p className="mt-3 max-w-xl text-base leading-7 text-white/80">
          {rejected
            ? t(
              "pendingPromoter.rejected.description",
            )
            : t(
              "pendingPromoter.pending.description",
            )}
        </p>

        <div className="mt-7 flex flex-wrap gap-3">
          <Link
            href="/account"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-lime/40 bg-lime/10 px-5 text-sm font-semibold text-lime transition hover:border-lime/70 hover:bg-lime/15"
          >
            <Settings
              aria-hidden="true"
              className="h-4 w-4"
            />

            {t(
              "pendingPromoter.accountDetails",
            )}
          </Link>

          <Link
            href="/help"
            className={
              rejected
                ? "inline-flex h-11 items-center justify-center rounded-md bg-danger px-5 text-sm font-bold text-black transition hover:bg-[#ff8ae2]"
                : "inline-flex h-11 items-center justify-center rounded-md bg-lime px-5 text-sm font-bold text-black transition hover:bg-[#d5ff52]"
            }
          >
            {t(
              "pendingPromoter.contactSupport",
            )}
          </Link>
        </div>
      </div>
    </DashboardContainer>
  )
}

function AdminDashboard({
  name,
  stats,
  home,
}: {
  name: string
  home: PromoterHome

  stats: {
    totalUsers: number
    pendingPromoters: number
    publishedEvents: number
    ticketsSold: number
    openSupportTickets: number
    pendingRefunds: number
    cancellationRequests: number
  }
}) {
  const t =
    useTranslations(
      "Dashboard",
    )

  const format =
    useFormatter()

  const ui =
    useTranslations(
      "UiDashboard.home",
    )

  const attention = [
    { key: "promoters", count: stats.pendingPromoters, href: "/dashboard/admin/promoters", tone: "warning" },
    { key: "refunds", count: stats.pendingRefunds, href: "/dashboard/admin/refunds", tone: "warning" },
    { key: "cancellations", count: stats.cancellationRequests, href: "/dashboard/admin/events", tone: "danger" },
    { key: "support", count: stats.openSupportTickets, href: "/dashboard/support", tone: "lime" },
  ].filter((item) => item.count > 0)

  return (
    <DashboardContainer>
      <DashboardHeader
        eyebrow={
          t("admin.eyebrow")
        }
        title={
          t("admin.welcome", {
            name,
          })
        }
        description={
          t(
            "admin.description",
          )
        }
      />

      <section aria-labelledby="admin-attention" className="mt-8 border-y border-line py-4">
        <h2 id="admin-attention" className="tt-eyebrow">
          {ui("attentionTitle")}
        </h2>
        {attention.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            {ui("attentionClear")}
          </p>
        ) : (
          <ul className="mt-3 flex flex-wrap gap-2">
            {attention.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  className="tt-chip transition hover:brightness-125"
                  data-tone={item.tone}
                >
                  <span className="tt-mono font-bold">{format.number(item.count)}</span>
                  {ui(`attention.${item.key}`)}
                  <ArrowRight aria-hidden className="h-3.5 w-3.5" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {home.events.length > 0 && (
        <section className="mt-8">
          <PromoterHomeContent
            events={home.events}
            stats={home.stats}
            nextUpId={home.nextUpId}
            upcomingCount={home.upcomingCount}
          />
        </section>
      )}

      {home.events.length > 0 && (
        <h2 className="mt-10 text-xl font-black tracking-[-0.02em] text-white">
          {t("admin.toolsTitle")}
        </h2>
      )}

      <h2 className="tt-display mt-10 text-2xl text-white">
        {ui("overviewTitle")}
      </h2>

      <StatsGrid>
        <StatCard
          tone="cyan"
          icon={Users}
          label={t(
            "admin.stats.totalUsers",
          )}
          value={format.number(
            stats.totalUsers,
          )}
        />

        <StatCard
          tone="pink"
          icon={BadgeCheck}
          label={t(
            "admin.stats.pendingPromoters",
          )}
          href="/dashboard/admin/promoters"
          value={format.number(
            stats.pendingPromoters,
          )}
        />

        <StatCard
          tone="lime"
          icon={
            CalendarDays
          }
          label={t(
            "admin.stats.publishedEvents",
          )}
          href="/dashboard/admin/events"
          value={format.number(
            stats.publishedEvents,
          )}
        />

        <StatCard
          tone="lime"
          icon={Ticket}
          label={t(
            "admin.stats.ticketsSold",
          )}
          href="/dashboard/admin/events"
          value={format.number(
            stats.ticketsSold,
          )}
        />

        <StatCard
          tone="cyan"
          icon={
            LifeBuoy
          }
          label={
            t(
              "admin.stats.openSupportTickets",
            )
          }
          href="/dashboard/support"
          value={
            format.number(
              stats.openSupportTickets,
            )
          }
        />

        <StatCard
          tone="pink"
          icon={RotateCcw}
          label={t(
            "admin.stats.refundRequests",
          )}
          href="/dashboard/admin/refunds"
          value={format.number(
            stats.pendingRefunds,
          )}
        />
      </StatsGrid>

      <h2 className="tt-display mt-10 text-2xl text-white">
        {ui("queuesTitle")}
      </h2>
      <p className="mt-1 text-sm text-muted">
        {ui("queuesBody")}
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <AdminLink
          href="/dashboard/events/new"
          icon={Plus}
          title={t(
            "admin.links.createEvent.title",
          )}
          description={t(
            "admin.links.createEvent.description",
          )}
        />

        <AdminLink
          href="/dashboard/admin/refunds"
          accent="pink"
          icon={RotateCcw}
          title={t(
            "admin.links.refunds.title",
          )}
          description={t(
            "admin.links.refunds.description",
          )}
          badge={
            stats.pendingRefunds > 0
              ? t(
                  "admin.links.refunds.waiting",
                  {
                    count:
                      stats.pendingRefunds,
                  },
                )
              : undefined
          }
        />

        {EXTERNAL_RESALE_ENABLED && (
          <AdminLink
            href="/dashboard/admin/tocktrade"
            accent="pink"
            icon={ShoppingBag}
            title={t("admin.links.tockTradeOtherApps.title")}
            description={t(
              "admin.links.tockTradeOtherApps.description",
            )}
          />
        )}

        <AdminLink
          href="/tickets"
          accent="cyan"
          icon={Ticket}
          title={t(
            "admin.links.myTickets.title",
          )}
          description={t(
            "admin.links.myTickets.description",
          )}
        />

        <AdminLink
          href="/dashboard/admin/promoters"
          accent="pink"
          icon={BadgeCheck}
          title={t(
            "admin.links.promoters.title",
          )}
          description={t(
            "admin.links.promoters.description",
          )}
        />

        <AdminLink
          href="/dashboard/admin/events"
          accent="lime"
          icon={
            CalendarDays
          }
          title={t(
            "admin.links.events.title",
          )}
          description={t(
            "admin.links.events.description",
          )}
          badge={
            stats.cancellationRequests > 0
              ? t(
                  "admin.links.events.cancellationRequests",
                  {
                    count:
                      stats.cancellationRequests,
                  },
                )
              : undefined
          }
        />

        <AdminLink
          href="/dashboard/support"
          accent="cyan"
          icon={LifeBuoy}
          title={t(
            "admin.links.support.title",
          )}
          description={t(
            "admin.links.support.description",
          )}
        />
      </div>
    </DashboardContainer>
  )
}

function DashboardContainer({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <main className="min-h-[calc(100vh-4rem)] tt-stage">
      <Handoff className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        {children}
      </Handoff>
    </main>
  )
}

const STUB_TONES = {
  lime: {
    card: "border-lime/40 from-[#2c3a14] via-[#151d15] to-[#10140f] hover:border-lime",
    text: "text-lime",
    glow: "hidden",
    chip: "bg-lime/15",
    number: "",
    line: "border-lime/35",
    notch: "border-lime/40",
  },
  cyan: {
    card: "border-lime/40 from-[#0f3a46] via-[#10232b] to-[#0e1418] hover:border-lime",
    text: "text-lime",
    glow: "hidden",
    chip: "bg-lime/15",
    number: "",
    line: "border-lime/35",
    notch: "border-lime/40",
  },
  pink: {
    card: "border-danger/40 from-[#42183f] via-[#24142a] to-[#16101a] hover:border-danger",
    text: "text-danger",
    glow: "hidden",
    chip: "bg-danger/15",
    number: "",
    line: "border-danger/35",
    notch: "border-danger/40",
  },
}

// A customer stat as a ticket stub: number on top, a torn perforation, and
// what tapping it does underneath. The whole stub is the link.
function TicketStub({
  href,
  icon: Icon,
  tone,
  tag,
  value,
  label,
  action,
}: {
  href: string
  icon: typeof Ticket
  tone: keyof typeof STUB_TONES
  tag: string
  value: number
  label: string
  action: string
}) {
  const colors =
    STUB_TONES[tone]

  return (
    <VelocityTilt className="min-w-0 rounded-md">
    <Link
      href={href}
      className={`group relative flex h-full min-w-0 flex-col overflow-hidden rounded-md border bg-gradient-to-br transition duration-200 hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${colors.card}`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full ${colors.glow}`}
      />

      <div className="relative flex flex-col gap-1.5 px-5 pb-4 pt-5 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md ${colors.chip} ${colors.text}`}>
            <Icon aria-hidden="true" className="h-[22px] w-[22px]" />
          </span>
          <span className={`truncate text-xs font-black uppercase tracking-[0.14em] ${colors.text}`}>
            {tag}
          </span>
        </div>

        <p className={`tt-stat-value mt-2.5 text-6xl leading-none ${colors.text} ${colors.number}`}>
          {value}
        </p>

        <p className="text-base font-extrabold text-white">
          {label}
        </p>
      </div>

      {/* The perforation, with a notch cut into each side. */}
      <div aria-hidden="true" className="relative">
        <span className={`absolute -left-3 -top-3 h-6 w-6 rounded-md border bg-background ${colors.notch}`} />
        <span className={`absolute -right-3 -top-3 h-6 w-6 rounded-md border bg-background ${colors.notch}`} />
        <div className={`mx-5 border-t-2 border-dashed ${colors.line}`} />
      </div>

      <div className={`relative flex items-center justify-between gap-3 px-5 py-4 text-sm font-black sm:px-6 ${colors.text}`}>
        {action}
        <ArrowRight aria-hidden="true" className="h-[18px] w-[18px] shrink-0 transition group-hover:translate-x-1 motion-reduce:transition-none" />
      </div>
    </Link>
    </VelocityTilt>
  )
}

function StatsGrid({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {children}
    </div>
  )
}

function StatCard({
  icon: Icon,
  label,
  value,
  tone = "default",
  href,
}: {
  icon: typeof Ticket
  label: string
  value: string
  tone?: "default" | "cyan" | "pink" | "lime" | "violet"
  // Makes the whole tile a link to the page behind the number.
  href?: string
}) {
  const colors = {
    default: "border-white/5 bg-surface text-lime",
    cyan: "border-lime/25 bg-surface text-lime",
    pink: "border-danger/25 bg-surface text-danger",
    lime: "border-lime/25 bg-surface text-lime",
    violet: "border-warning/25 bg-surface text-warning",
  }
  const className =
    tone === "default"
      ? "tt-card p-5"
      : `min-w-0 rounded-md border p-4 sm:p-5 ${colors[tone]}`

  const content = (
    <>
      <span className={`flex h-10 w-10 items-center justify-center rounded-md ${tone === "default" ? "bg-lime/10 text-lime" : "bg-white/5"}`}>
        <Icon
          aria-hidden="true"
          className="h-5 w-5"
        />
      </span>

      <p className={`${tone === "default" ? "mt-5" : "mt-4 break-words"} tt-stat-value text-3xl text-white`}>
        {value}
      </p>

      <p className="mt-1 text-sm font-bold leading-5 text-white/85">
        {label}
      </p>
    </>
  )

  return href ? (
    <Link
      href={href}
      className={`${className} tt-card-hover block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime`}
    >
      {content}
    </Link>
  ) : (
    <div className={className}>
      {content}
    </div>
  )
}

function EventStatusBadge({
  status,
  label,
}: {
  status: string
  label: string
}) {
  const tone =
    status === "published"
      ? "lime"
      : status ===
        "rejected"
        ? "danger"
        : status ===
          "pending_review"
          ? "warning"
          : undefined

  return (
    <span
      className="tt-chip"
      data-tone={tone}
    >
      {status === "pending_review" && (
        <span aria-hidden className="tt-dot" data-live="true" />
      )}
      {label}
    </span>
  )
}


function EmptyState({
  icon: Icon,
  title,
  description,
  href,
  action,
}: {
  icon: typeof Ticket
  title: string
  description: string
  href: string
  action: string
}) {
  return (
    <div className="mt-8 rounded-md border border-dashed border-line px-6 py-14 text-center">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-md bg-lime/10">
        <Icon
          aria-hidden="true"
          className="h-7 w-7 text-lime"
        />
      </span>

      <h2 className="mt-5 text-2xl font-black tracking-[-0.02em] text-white">
        {title}
      </h2>

      <p className="mt-2 text-base text-white/85">
        {description}
      </p>

      <Magnetic className="mt-6 inline-block">
        <Link
          href={href}
          className="tt-primary"
        >
          {action}
        </Link>
      </Magnetic>
    </div>
  )
}

function AdminLink({
  href,
  icon: Icon,
  title,
  description,
  badge,
  accent = "lime",
}: {
  href: string
  icon: typeof Ticket
  title: string
  description: string
  badge?: string
  accent?: "lime" | "cyan" | "pink"
}) {
  // TicketTock colours, matching the app: lime for making and selling,
  // cyan for people and support, pink for money.
  const accentClasses = {
    lime: {
      icon: "bg-lime/10 text-lime",
      border: "hover:border-lime/40",
      badge: "bg-lime text-black",
      arrow: "group-hover:text-lime",
    },
    cyan: {
      icon: "bg-lime/10 text-lime",
      border: "hover:border-lime/40",
      badge: "bg-lime text-black",
      arrow: "group-hover:text-lime",
    },
    pink: {
      icon: "bg-danger/10 text-danger",
      border: "hover:border-danger/40",
      badge: "bg-danger text-black",
      arrow: "group-hover:text-danger",
    },
  }[accent]

  return (
    <Link
      href={href}
      className={`tt-card tt-card-hover group flex items-center gap-4 p-5 ${accentClasses.border}`}
    >
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md ${accentClasses.icon}`}>
        <Icon
          aria-hidden="true"
          className="h-5 w-5"
        />
      </span>

      <div>
        <p className="flex flex-wrap items-center gap-2 font-semibold text-white">
          {title}

          {badge && (
            <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${accentClasses.badge}`}>
              {badge}
            </span>
          )}
        </p>

        <p className="mt-1 text-xs leading-5 text-white/75">
          {description}
        </p>
      </div>

      <ArrowRight
        aria-hidden="true"
        className={`ml-auto h-4 w-4 text-white/65 transition group-hover:translate-x-1 ${accentClasses.arrow}`}
      />
    </Link>
  )
}