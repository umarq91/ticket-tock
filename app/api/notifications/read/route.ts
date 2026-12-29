// POST /api/notifications/read  { ids: ["…"] }  or  { before: "<ISO time>" }
//
// Marks notifications as read. Things to do stay on the list until they are
// done. `before` is the time of the newest one on screen, so one that arrives
// meanwhile stays unread.
import { NextResponse, type NextRequest } from "next/server"
import { z } from "zod"

import { mobileCorsHeaders, mobileOptionsResponse } from "@/lib/mobile-auth/cors"
import { requireAppOrWebUser } from "@/lib/mobile-auth/requireAppOrWebUser"
import { markNotificationsRead } from "@/lib/notifications/inbox"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const headers = { ...mobileCorsHeaders, "Cache-Control": "no-store" }

const bodySchema = z.union([
  z.strictObject({ ids: z.array(z.string().regex(/^[0-9a-f]{24}$/i)).min(1).max(100) }),
  z.strictObject({ before: z.iso.datetime().transform(value => new Date(value)) }),
])

export const OPTIONS = mobileOptionsResponse

export async function POST(request: NextRequest) {
  const user = await requireAppOrWebUser(request)
  if (!user) {
    return NextResponse.json({ ok: false, error: { code: "authentication_required" } }, { status: 401, headers })
  }
  const body = bodySchema.safeParse(await request.json().catch(() => null))
  if (!body.success) {
    return NextResponse.json({ ok: false, error: { code: "validation_failed" } }, { status: 422, headers })
  }
  const counts = await markNotificationsRead(user.id, body.data)
  return NextResponse.json({ ok: true, data: { counts } }, { headers })
}
