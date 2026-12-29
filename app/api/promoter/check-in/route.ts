// app/api/promoter/check-in/route.ts

import type {
  NextRequest,
} from "next/server"
import {
  Types,
} from "mongoose"

import {
  auth,
} from "@/auth"
import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
import {
  dbConnect,
} from "@/lib/dbConnect"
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

export async function POST(
  request: NextRequest,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return apiError(
      "authentication_required",
      401,
    )
  }

  let body: unknown

  try {
    body =
      await request.json()
  } catch {
    return apiError(
      "invalid_json",
      400,
    )
  }

  const validation =
    checkInTicketSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return apiError(
      "invalid_ticket_code",
      400,
    )
  }

  const publicId =
    verifyTicketToken(
      validation.data.token,
    )

  if (!publicId) {
    return apiError(
      "invalid_ticket_code",
      400,
    )
  }

  await dbConnect()

  const ticket =
    await Ticket.findOne({
      publicId,
    })

  if (!ticket) {
    return apiError(
      "ticket_not_found",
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
    return apiError(
      "event_not_found",
      404,
    )
  }

  // Admin, the owner, or a team member who may scan (door staff,
  // Cantina item 6). Checked per ticket: only this event's team.
  const scanAccess =
    await resolvePromoterAccess({
      userId:
        session.user.id,
      promoterId:
        event.promoterId.toString(),
    })

  if (
    !scanAccess ||
    !can(
      scanAccess,
      "checkin.scan",
    )
  ) {
    return apiError(
      "event_access_denied",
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
      return apiError(
        "promoter_not_approved",
        403,
      )
    }
  }

  if (
    ![
      "published",
      "completed",
    ].includes(event.status)
  ) {
    return apiError(
      "event_not_checkable",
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

  if (now < checkInStart) {
    return apiError(
      "check_in_not_open",
      409,
    )
  }

  if (now > checkInEnd) {
    return apiError(
      "check_in_closed",
      409,
    )
  }

  if (
    ticket.status === "used"
  ) {
    return apiError(
      "ticket_already_used",
      409,
      {
        checkedInAt:
          ticket.checkedInAt,
      },
    )
  }

  if (
    ticket.status !== "active"
  ) {
    return apiError(
      `ticket_${ticket.status}`,
      409,
    )
  }

  const checkedInTicket =
    await Ticket.findOneAndUpdate(
      {
        _id:
          ticket._id,
        status: "active",
      },

      {
        $set: {
          status: "used",
          checkedInAt: now,
          checkedInBy:
            new Types.ObjectId(
              session.user.id,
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
      latestTicket?.status ===
      "used"
    ) {
      return apiError(
        "ticket_already_used",
        409,
        {
          checkedInAt:
            latestTicket.checkedInAt,
        },
      )
    }

    return apiError(
      "check_in_conflict",
      409,
    )
  }

  const tier =
    await TicketTier.findById(
      ticket.ticketTierId,
    )
      .select("content")
      .lean()

  return apiSuccess({
    ticket: {
      publicId:
        ticket.publicId,

      status: "used",

      checkedInAt:
        checkedInTicket.checkedInAt,

      eventTitle:
        event.content?.es
          ?.title ??
        event.content?.en
          ?.title ??
        null,

      tierName:
        tier?.content?.es
          ?.name ??
        tier?.content?.en
          ?.name ??
        null,

      venueName:
        event.location
          .venueName,

      city:
        event.location.city,
    },
  })
}