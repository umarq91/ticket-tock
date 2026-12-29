import {
  loadPromoterHome,
} from "@/lib/dashboard/loadPromoterHome"
import { absoluteEventCoverUrl } from "@/lib/events/defaultCover"
import {
  Types,
} from "mongoose"

import {
  NextResponse,
} from "next/server"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import Event from "@/models/Event"
import Order from "@/models/Order"
import TicketRefund from "@/models/TicketRefund"
import SupportTicket from "@/models/SupportTicket"
import Ticket from "@/models/Ticket"
import { getCustomerTicketStats } from "@/lib/tickets/customerTicketStats"
import TicketTier from "@/models/TicketTier"
import User from "@/models/User"
import {
  getMobileActingPromoter,
} from "@/lib/team/context"
import {
  redactPromoterHome,
} from "@/lib/team/redact"

type SupportedLocale =
  | "en"
  | "es-MX"
  | "pt-BR"

interface GrossSalesResult {
  _id: string
  amount: number
}

interface TicketCapacityResult {
  totalQuantity: number
}

function jsonResponse(
  body: unknown,
  status = 200,
) {
  return NextResponse.json(
    body,
    {
      status,
      headers:
        mobileCorsHeaders,
    },
  )
}

function getLocale(
  request: Request,
): SupportedLocale {
  const value =
    new URL(
      request.url,
    ).searchParams.get(
      "locale",
    )

  if (
    value === "en" ||
    value === "es-MX" ||
    value === "pt-BR"
  ) {
    return value
  }

  return "es-MX"
}

function resolveContent<
  T extends {
    es?: unknown
    en?: unknown
    pt?: unknown
  },
>(
  content:
    | T
    | null
    | undefined,

  locale:
    SupportedLocale,
) {
  if (!content) {
    return undefined
  }

  if (
    locale === "pt-BR"
  ) {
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

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function GET(
  request: Request,
) {
  const mobileUser =
    await requireMobileUser(
      request,
    )

  if (!mobileUser) {
    return jsonResponse(
      {
        success: false,
        error:
          "authentication_required",
      },
      401,
    )
  }

  const locale =
    getLocale(
      request,
    )

  try {
    if (
      !mobileUser.emailVerified &&
      mobileUser.role !==
        "admin" &&
      mobileUser.role !==
        "rep"
    ) {
      return jsonResponse({
        success: true,

        data: {
          kind:
            "email_verification_required",

          user: {
            name:
              mobileUser.name,

            email:
              mobileUser.email,

            role:
              mobileUser.role,
          },
        },
      })
    }

    await dbConnect()

    if (
      mobileUser.role ===
      "admin"
    ) {
      const [
        totalUsers,
        pendingPromoters,
        publishedEvents,
        ticketsSold,
        openSupportTickets,
        pendingRefunds,
      ] = await Promise.all([
        User.countDocuments({
          accountStatus:
            "active",
        }),

        User.countDocuments({
          role:
            "promoter",

          promoterStatus:
            "pending",

          accountStatus:
            "active",
        }),

        Event.countDocuments({
          status:
            "published",
        }),

        Ticket.countDocuments({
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

        SupportTicket
          .countDocuments({
            status: {
              $nin: [
                "resolved",
                "closed",
              ],
            },
          }),

        // Customer refund requests waiting for an admin.
        TicketRefund.countDocuments({
          status: "requested",
        }),
      ])

      // Admins who create their own events see them too.
      const home =
        await loadPromoterHome(
          mobileUser.id,
          locale,
        )

      return jsonResponse({
        success: true,

        data: {
          kind:
            "admin",

          home,

          user: {
            name:
              mobileUser.name,

            email:
              mobileUser.email,

            role:
              mobileUser.role,
          },

          stats: {
            totalUsers,
            pendingPromoters,
            publishedEvents,
            ticketsSold,
            openSupportTickets,
            pendingRefunds,
          },
        },
      })
    }

    if (
      mobileUser.role ===
      "rep"
    ) {
      const [
        openTickets,
        unreadTickets,
      ] = await Promise.all([
        SupportTicket
          .countDocuments({
            status: {
              $nin: [
                "resolved",
                "closed",
              ],
            },
          }),

        SupportTicket
          .countDocuments({
            staffUnread:
              true,

            status: {
              $nin: [
                "resolved",
                "closed",
              ],
            },
          }),
      ])

      return jsonResponse({
        success: true,

        data: {
          kind:
            "rep",

          user: {
            name:
              mobileUser.name,

            email:
              mobileUser.email,

            role:
              mobileUser.role,
          },

          stats: {
            openTickets,
            unreadTickets,
          },
        },
      })
    }

    // Acting for someone else's team (Cantina item 6): that team's events,
    // without what this person may not see.
    const acting =
      await getMobileActingPromoter(
        request,
        mobileUser.id,
        {
          strict: false,
        },
      )

    if (
      acting &&
      !acting.access.isOwner &&
      !acting.access.isAdmin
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
            locale,
          ),
          acting.access,
        )

      return jsonResponse({
        success: true,

        data: {
          kind:
            "promoter",

          home,

          user: {
            name:
              mobileUser.name,

            email:
              mobileUser.email,

            role:
              mobileUser.role,
          },

          stats: {
            publishedEvents:
              home.stats.publishedEvents,
            ticketsSold:
              home.stats.ticketsSold,
            grossSales:
              home.stats.grossSales,
            conversionRate:
              home.stats.conversionRate,
          },

          events: [],

          team: {
            promoterId:
              acting.access.promoterId,
            name:
              team?.name ?? "",
            role:
              team?.role ?? null,
            permissions:
              acting.access.permissions,
          },
        },
      })
    }

    if (
      mobileUser.role ===
      "promoter"
    ) {
      if (
        mobileUser
          .promoterStatus !==
        "approved"
      ) {
        return jsonResponse({
          success: true,

          data: {
            kind:
              "pending_promoter",

            user: {
              name:
                mobileUser.name,

              email:
                mobileUser.email,

              role:
                mobileUser.role,
            },

            promoterStatus:
              mobileUser
                .promoterStatus,
          },
        })
      }

      const promoterId =
        new Types.ObjectId(
          mobileUser.id,
        )

      const [
        eventDocuments,
        publishedEvents,
        ticketsSold,
        grossSalesDocuments,
        ticketCapacityDocuments,
      ] = await Promise.all([
        Event.find({
          promoterId,
        })
          .select(
            [
              "slug",
              "content",
              "status",
              "coverImage",
              "startsAt",
              "timezone",
              "location",
            ].join(" "),
          )
          .sort({
            createdAt: -1,
          })
          .limit(100)
          .lean(),

        Event.countDocuments({
          promoterId,

          status:
            "published",
        }),

        Ticket.countDocuments({
          promoterId,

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

        Order.aggregate<
          GrossSalesResult
        >([
          {
            $match: {
              promoterId,

              status: {
                $in: [
                  "paid",
                  "partially_refunded",
                  "refunded",
                  "disputed",
                ],
              },
            },
          },

          {
            $group: {
              _id:
                "$currency",

              amount: {
                $sum:
                  "$subtotal",
              },
            },
          },

          {
            $sort: {
              _id: 1,
            },
          },
        ]),

        TicketTier.aggregate<
          TicketCapacityResult
        >([
          {
            $match: {
              promoterId,
            },
          },

          {
            $group: {
              _id: null,

              totalQuantity: {
                $sum:
                  "$totalQuantity",
              },
            },
          },
        ]),
      ])

      const totalTicketCapacity =
        ticketCapacityDocuments[0]
          ?.totalQuantity ??
        0

      const conversionRate =
        totalTicketCapacity > 0
          ? Math.min(
            1,

            ticketsSold /
            totalTicketCapacity,
          )
          : 0

      const events =
        eventDocuments.map(
          event => {
            const content =
              resolveContent(
                event.content,
                locale,
              ) as
                | {
                  title?: string
                }
                | undefined

            return {
              id:
                event._id
                  .toString(),

              slug:
                event.slug,

              title:
                content
                  ?.title ??
                "Untitled event",

              status:
                event.status,

              image:
                absoluteEventCoverUrl(event),

              startsAt:
                event.startsAt
                  .toISOString(),

              timezone:
                event.timezone,

              venueName:
                event.location
                  .venueName,

              city:
                event.location
                  .city,
            }
          },
        )

      const home =
        await loadPromoterHome(
          mobileUser.id,
          locale,
        )

      return jsonResponse({
        success: true,

        data: {
          kind:
            "promoter",

          home,

          user: {
            name:
              mobileUser.name,

            email:
              mobileUser.email,

            role:
              mobileUser.role,
          },

          stats: {
            publishedEvents,
            ticketsSold,

            grossSales:
              grossSalesDocuments.map(
                summary => ({
                  currency:
                    summary._id,

                  amount:
                    summary.amount,
                }),
              ),

            conversionRate,
          },

          events,
        },
      })
    }

    // Tickets for events that are over don't count (same as My tickets).
    const {
      activeTickets,
      upcomingEvents,
      listedForResale,
      listedFromOtherApps,
      nextEvent,
    } =
      await getCustomerTicketStats(
        mobileUser.id,
      )

    return jsonResponse({
      success: true,

      data: {
        kind:
          "customer",

        user: {
          name:
            mobileUser.name,

          email:
            mobileUser.email,

          role:
            mobileUser.role,
        },

        stats: {
          activeTickets,

          upcomingEvents,

          // Older app versions still read watchedEvents.
          watchedEvents: 0,

          // Both kinds: TicketTock tickets and tickets from other apps.
          listedForResale,

          // Of those, how many are from other apps.
          listedFromOtherApps,

          // Soonest upcoming event (ISO start + time zone), or null.
          nextEvent,
        },
      },
    })
  } catch (error) {
    console.error(
      "Mobile dashboard failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "dashboard_failed",
      },
      500,
    )
  }
}