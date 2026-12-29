// api/mobile/scanner/events/[eventId]/check-ins
//
// Door control (Cantina item 8): check tickets in for one event, in a
// batch. The app sends the scans it made offline (QR hash + when) and
// names tapped on the guest list (ticket id). Each ticket is checked in
// once; the reply says per item what happened, plus the new counts.

import {
  NextResponse,
} from "next/server"

import {
  authorizeDoor,
} from "@/lib/checkin/doorRequest"
import {
  applyCheckIns,
  loadDoorCounts,
} from "@/lib/checkin/doorList"
import {
  MAX_SYNC_ITEMS,
  normalizeSyncItems,
  type SyncItemInput,
} from "@/lib/checkin/doorRules"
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
    headers: mobileCorsHeaders,
  })
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

// Live count only (the door's "sold / in" number).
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

    return respond({
      success: true,
      data: { counts: await loadDoorCounts(door.event._id) },
    })
  } catch (error) {
    console.error("Door counts failed:", error)
    return respond({ success: false, error: "server_error" }, 500)
  }
}

export async function POST(
  request: Request,
  { params }: RouteProps,
) {
  const user = await requireMobileUser(request)

  if (!user) {
    return respond({ success: false, error: "authentication_required" }, 401)
  }

  let body: { items?: unknown } | null

  try {
    body = await request.json()
  } catch {
    return respond({ success: false, error: "invalid_json" }, 400)
  }

  if (
    !Array.isArray(body?.items) ||
    body.items.length === 0 ||
    body.items.length > MAX_SYNC_ITEMS
  ) {
    return respond({ success: false, error: "invalid_items" }, 400)
  }

  const { eventId } = await params

  try {
    const door = await authorizeDoor({ userId: user.id, eventId })

    if (!door.ok) {
      return respond({ success: false, error: door.error }, door.status)
    }

    const { items } = normalizeSyncItems(
      body.items as SyncItemInput[],
      new Date(),
    )

    const results = await applyCheckIns({
      event: door.event,
      items,
      actorId: user.id,
    })

    return respond({
      success: true,
      data: {
        results,
        counts: await loadDoorCounts(door.event._id),
      },
    })
  } catch (error) {
    console.error("Door check-ins failed:", error)
    return respond({ success: false, error: "server_error" }, 500)
  }
}
