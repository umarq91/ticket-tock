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

import {
  verifyTicketToken,
} from "@/lib/tickets/ticketToken"

import {
  checkInTicketSchema,
} from "@/lib/validation/checkIn"

import {
  resolvePromoterAccess,
} from "@/lib/team/access"
import {
  can,
} from "@/lib/team/permissions"
import Event from "@/models/Event"
import User from "@/models/User"
import Ticket from "@/models/Ticket"
import TicketTier from "@/models/TicketTier"

const CHECK_IN_EARLY_HOURS =
  12

const CHECK_IN_LATE_HOURS =
  24

type SupportedLocale =
  | "en"
  | "es-MX"
  | "pt-BR"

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

function getRequestLocale(
  body: unknown,
): SupportedLocale {
  if (
    typeof body !==
      "object" ||
    body === null
  ) {
    return "es-MX"
  }

  const locale =
    (
      body as {
        locale?: unknown
      }
    ).locale

  if (
    locale === "en" ||
    locale === "es-MX" ||
    locale === "pt-BR"
  ) {
    return locale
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

export async function POST(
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

  let body: unknown

  try {
    body =
      await request.json()
  } catch {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_json",
      },
      400,
    )
  }

  const validation =
    checkInTicketSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_ticket_code",
      },
      400,
    )
  }

  const locale =
    getRequestLocale(
      body,
    )

  const publicId =
    verifyTicketToken(
      validation.data.token,
    )

  if (!publicId) {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_ticket_code",
      },
      400,
    )
  }

  try {
    await dbConnect()

    const ticket =
      await Ticket.findOne({
        publicId,
      })

    if (!ticket) {
      return jsonResponse(
        {
          success: false,
          error:
            "ticket_not_found",
        },
        404,
      )
    }

    const event =
      await Event.findById(
        ticket.eventId,
      )
        .select(
          [
            "promoterId",
            "content",
            "status",
            "startsAt",
            "endsAt",
            "doorsOpenAt",
            "timezone",
            "location",
          ].join(" "),
        )
        .lean()

    if (!event) {
      return jsonResponse(
        {
          success: false,
          error:
            "event_not_found",
        },
        404,
      )
    }

    // Admin, the owner, or a team member who may scan (door staff,
    // Cantina item 6). Checked per ticket: only this event's team.
    const scanAccess =
      await resolvePromoterAccess({
        userId:
          mobileUser.id,
        promoterId:
          event.promoterId
            .toString(),
      })

    if (
      !scanAccess ||
      !can(
        scanAccess,
        "checkin.scan",
      )
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            "event_access_denied",
        },
        403,
      )
    }

    // The promoter account must be approved, as before.
    if (!scanAccess.isAdmin) {
      const owner =
        await User.findById(
          event.promoterId,
        )
          .select("promoterStatus")
          .lean()

      if (
        owner?.promoterStatus !==
        "approved"
      ) {
        return jsonResponse(
          {
            success: false,
            error:
              "promoter_not_approved",
          },
          403,
        )
      }
    }

    if (
      ![
        "published",
        "completed",
      ].includes(
        event.status,
      )
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            "event_not_checkable",
        },
        409,
      )
    }

    const now =
      new Date()

    const checkInStart =
      new Date(
        (
          event.doorsOpenAt ??
          event.startsAt
        ).getTime() -
        CHECK_IN_EARLY_HOURS *
          60 *
          60 *
          1000,
      )

    const checkInEnd =
      new Date(
        (
          event.endsAt ??
          event.startsAt
        ).getTime() +
        CHECK_IN_LATE_HOURS *
          60 *
          60 *
          1000,
      )

    if (
      now <
      checkInStart
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            "check_in_not_open",
        },
        409,
      )
    }

    if (
      now >
      checkInEnd
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            "check_in_closed",
        },
        409,
      )
    }

    if (
      ticket.status ===
      "used"
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            "ticket_already_used",

          details: {
            checkedInAt:
              ticket.checkedInAt
                ?.toISOString() ??
              null,
          },
        },
        409,
      )
    }

    if (
      ticket.status !==
      "active"
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            `ticket_${ticket.status}`,
        },
        409,
      )
    }

    const checkedInTicket =
      await Ticket
        .findOneAndUpdate(
          {
            _id:
              ticket._id,

            status:
              "active",
          },

          {
            $set: {
              status:
                "used",

              checkedInAt:
                now,

              checkedInBy:
                new Types.ObjectId(
                  mobileUser.id,
                ),
            },
          },

          {
            new: true,
          },
        )

    if (!checkedInTicket) {
      const latestTicket =
        await Ticket.findById(
          ticket._id,
        )
          .select(
            "status checkedInAt",
          )
          .lean()

      if (
        latestTicket
          ?.status ===
        "used"
      ) {
        return jsonResponse(
          {
            success: false,
            error:
              "ticket_already_used",

            details: {
              checkedInAt:
                latestTicket
                  .checkedInAt
                  ?.toISOString() ??
                null,
            },
          },
          409,
        )
      }

      return jsonResponse(
        {
          success: false,
          error:
            "check_in_conflict",
        },
        409,
      )
    }

    const tier =
      await TicketTier.findById(
        ticket.ticketTierId,
      )
        .select(
          "content",
        )
        .lean()

    const eventContent =
      resolveContent(
        event.content,
        locale,
      ) as
        | {
          title?: string
        }
        | undefined

    const tierContent =
      resolveContent(
        tier?.content,
        locale,
      ) as
        | {
          name?: string
        }
        | undefined

    return jsonResponse({
      success: true,

      data: {
        ticket: {
          publicId:
            ticket.publicId,

          status:
            "used",

          checkedInAt:
            checkedInTicket
              .checkedInAt
              ?.toISOString() ??
            now.toISOString(),

          eventTitle:
            eventContent
              ?.title ??
            null,

          tierName:
            tierContent
              ?.name ??
            null,

          venueName:
            event.location
              .venueName,

          city:
            event.location
              .city,
        },
      },
    })
  } catch (error) {
    console.error(
      "Mobile ticket check-in failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "check_in_failed",
      },
      500,
    )
  }
}