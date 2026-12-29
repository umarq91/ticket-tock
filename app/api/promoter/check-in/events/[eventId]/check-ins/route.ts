// api/promoter/check-in/events/[eventId]/check-ins
//
// Door control on the website (Cantina item 8): the live count (GET) and
// checking someone in from the guest list (POST { items: [{ publicId }] }).
// Same rules as the app's /api/mobile/scanner/events/[eventId]/check-ins.

import type {
  NextRequest,
} from "next/server"

import {
  auth,
} from "@/auth"
import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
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

interface RouteProps {
  params: Promise<{
    eventId: string
  }>
}

export async function GET(
  _request: NextRequest,
  { params }: RouteProps,
) {
  const session = await auth()

  if (!session?.user?.id) {
    return apiError("authentication_required", 401)
  }

  const { eventId } = await params
  const door = await authorizeDoor({ userId: session.user.id, eventId })

  if (!door.ok) {
    return apiError(door.error, door.status)
  }

  return apiSuccess({
    counts: await loadDoorCounts(door.event._id),
  })
}

export async function POST(
  request: NextRequest,
  { params }: RouteProps,
) {
  const session = await auth()

  if (!session?.user?.id) {
    return apiError("authentication_required", 401)
  }

  let body: { items?: unknown } | null

  try {
    body = await request.json()
  } catch {
    return apiError("invalid_json", 400)
  }

  if (
    !Array.isArray(body?.items) ||
    body.items.length === 0 ||
    body.items.length > MAX_SYNC_ITEMS
  ) {
    return apiError("invalid_items", 400)
  }

  const { eventId } = await params
  const door = await authorizeDoor({ userId: session.user.id, eventId })

  if (!door.ok) {
    return apiError(door.error, door.status)
  }

  const { items } = normalizeSyncItems(
    body.items as SyncItemInput[],
    new Date(),
  )

  const results = await applyCheckIns({
    event: door.event,
    items,
    actorId: session.user.id,
  })

  return apiSuccess({
    results,
    counts: await loadDoorCounts(door.event._id),
  })
}
