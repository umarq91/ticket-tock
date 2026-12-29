// GET /api/notifications?view=all|todo|unread&limit=20&cursor=…&locale=…
//
// The signed-in person's notifications, newest first, for the website
// (session) and the app (Bearer token). `locale` is for the app; the website
// uses the visitor's chosen language.
import { NextResponse, type NextRequest } from "next/server"
import { getLocale } from "next-intl/server"

import { currentLocale, defaultLocale, isSupportedLocale } from "@/i18n/config"
import { mobileCorsHeaders, mobileOptionsResponse } from "@/lib/mobile-auth/cors"
import { requireAppOrWebUser } from "@/lib/mobile-auth/requireAppOrWebUser"
import { listNotifications, NOTIFICATION_VIEWS } from "@/lib/notifications/inbox"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const headers = { ...mobileCorsHeaders, "Cache-Control": "no-store" }

export const OPTIONS = mobileOptionsResponse

export async function GET(request: NextRequest) {
  const user = await requireAppOrWebUser(request)
  if (!user) {
    return NextResponse.json({ ok: false, error: { code: "authentication_required" } }, { status: 401, headers })
  }

  const query = request.nextUrl.searchParams
  const requested = currentLocale(query.get("locale") ?? await getLocale())
  const limit = Math.trunc(Number(query.get("limit"))) || 20
  const page = await listNotifications({
    userId: user.id,
    view: NOTIFICATION_VIEWS.find(view => view === query.get("view")) ?? "all",
    cursor: query.get("cursor"),
    limit: Math.min(Math.max(limit, 1), 50),
    locale: isSupportedLocale(requested) ? requested : defaultLocale,
  })
  return NextResponse.json({ ok: true, data: page }, { headers })
}
