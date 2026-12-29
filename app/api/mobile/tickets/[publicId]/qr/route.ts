import QRCode from "qrcode"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  createTicketToken,
} from "@/lib/tickets/ticketToken"

import Ticket from "@/models/Ticket"

interface RouteContext {
  params: Promise<{
    publicId: string
  }>
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function GET(
  request: Request,

  context:
    RouteContext,
) {
  const user =
    await requireMobileUser(
      request,
    )

  if (!user) {
    return new Response(
      "Unauthorized",
      {
        status: 401,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  const {
    publicId,
  } =
    await context.params

  await dbConnect()

  const ticket =
    await Ticket.findOne({
      publicId,

      customerId:
        user.id,
    })
      .select(
        "publicId status",
      )
      .lean()

  if (!ticket) {
    return new Response(
      "Not found",
      {
        status: 404,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  if (
    ticket.status !==
    "active"
  ) {
    return new Response(
      "Ticket unavailable",
      {
        status: 410,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  const token =
    createTicketToken(
      ticket.publicId,
    )

  const svg =
    await QRCode.toString(
      token,
      {
        type:
          "svg",

        width:
          360,

        margin:
          2,

        errorCorrectionLevel:
          "M",

        color: {
          dark:
            "#08090b",

          light:
            "#ffffff",
        },
      },
    )

  return new Response(
    svg,
    {
      status: 200,

      headers: {
        ...mobileCorsHeaders,

        "Content-Type":
          "image/svg+xml; charset=utf-8",

        "Cache-Control":
          "private, no-store, max-age=0",

        "X-Content-Type-Options":
          "nosniff",
      },
    },
  )
}