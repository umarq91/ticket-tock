// api/mobile/scanner/events
//
// Door control (Cantina item 8): the events the door phone can scan for the
// team chosen in the app (X-TicketTock-Team), with sold / checked-in
// counts. The phone then downloads one event's door list.

import {
  NextResponse,
} from "next/server"

import {
  doorLocale,
} from "@/lib/checkin/doorRequest"
import {
  listDoorEvents,
} from "@/lib/checkin/doorList"
import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"
import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"
import {
  getMobileActingPromoter,
} from "@/lib/team/context"
import {
  can,
} from "@/lib/team/permissions"
import User from "@/models/User"

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: mobileCorsHeaders,
  })
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function GET(request: Request) {
  const user = await requireMobileUser(request)

  if (!user) {
    return respond({ success: false, error: "authentication_required" }, 401)
  }

  try {
    const acting = await getMobileActingPromoter(request, user.id)

    if (!acting || !can(acting.access, "checkin.scan")) {
      return respond({ success: false, error: "event_access_denied" }, 403)
    }

    if (!acting.access.isAdmin) {
      const owner =
        await User.findById(acting.access.promoterId)
          .select("promoterStatus")
          .lean()

      if (owner?.promoterStatus !== "approved") {
        return respond({ success: false, error: "promoter_not_approved" }, 403)
      }
    }

    const locale = doorLocale(new URL(request.url).searchParams.get("locale"))

    const events = await listDoorEvents({
      promoterId: acting.access.promoterId,
      locale,
    })

    return respond({
      success: true,
      data: { events },
    })
  } catch (error) {
    console.error("Door events failed:", error)
    return respond({ success: false, error: "server_error" }, 500)
  }
}
