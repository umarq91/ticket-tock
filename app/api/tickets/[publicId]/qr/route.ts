// app/api/tickets/[publicId]/qr/route.ts

import QRCode from "qrcode"

import {
  auth,
} from "@/auth"
import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  createTicketToken,
} from "@/lib/tickets/ticketToken"
import Ticket from "@/models/Ticket"

interface RouteProps {
  params: Promise<{
    publicId: string
  }>
}

export async function GET(
  _request: Request,
  {
    params,
  }: RouteProps,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return new Response(
      "Unauthorized",
      {
        status: 401,
      },
    )
  }

  const {
    publicId,
  } = await params

  await dbConnect()

  const ticket =
    await Ticket.findOne({
      publicId,
      customerId:
        session.user.id,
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
      },
    )
  }

  if (
    ticket.status !== "active"
  ) {
    return new Response(
      "Ticket unavailable",
      {
        status: 410,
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
        type: "svg",
        width: 360,
        margin: 2,
        errorCorrectionLevel:
          "M",

        color: {
          dark: "#08090b",
          light: "#ffffff",
        },
      },
    )

  return new Response(svg, {
    status: 200,

    headers: {
      "Content-Type":
        "image/svg+xml; charset=utf-8",

      "Cache-Control":
        "private, no-store, max-age=0",

      "X-Content-Type-Options":
        "nosniff",
    },
  })
}