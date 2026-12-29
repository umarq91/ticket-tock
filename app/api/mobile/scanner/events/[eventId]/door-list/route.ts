// api/mobile/scanner/events/[eventId]/door-list
//
// Door control (Cantina item 8): the guest list a door phone keeps for
// offline scanning. Each ticket carries the sha-256 of its QR (never the
// QR itself), so the phone can recognise real tickets without signal.
// Door staff without "customers.view" get "Juan P." and no emails.

import {
  NextResponse,
} from "next/server"

import {
  authorizeDoor,
  doorLocale,
} from "@/lib/checkin/doorRequest"
import {
  buildDoorList,
} from "@/lib/checkin/doorList"
import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"
import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

interface RouteProps {
  params: Promise<{
    eventId: string
  }>
}

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      ...mobileCorsHeaders,
      "Cache-Control": "no-store",
    },
  })
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function GET(
  request: Request,
  { params }: RouteProps,
) {
  const user = await requireMobileUser(request)

  if (!user) {
    return respond({ success: false, error: "authentication_required" }, 401)
  }

  const { eventId } = await params

  try {
    const door = await authorizeDoor({ userId: user.id, eventId })

    if (!door.ok) {
      return respond({ success: false, error: door.error }, door.status)
    }

    const list = await buildDoorList({
      event: door.event,
      access: door.access,
      locale: doorLocale(new URL(request.url).searchParams.get("locale")),
    })

    return respond({ success: true, data: list })
  } catch (error) {
    console.error("Door list failed:", error)
    return respond({ success: false, error: "server_error" }, 500)
  }
}
