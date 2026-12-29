import { NextResponse, type NextRequest } from "next/server"
import { PRIMARY_TICKETING_ENABLED } from "@/lib/features"
import { isDisabledPrimaryApi, isHiddenPrimaryPage } from "@/lib/resaleOnlyRoutes"

export function proxy(request: NextRequest) {
  if (PRIMARY_TICKETING_ENABLED) return NextResponse.next()
  const path = request.nextUrl.pathname

  if (isDisabledPrimaryApi(path, request.method)) {
    return NextResponse.json(
      { success: false, error: "primary_ticketing_disabled" },
      { status: 404, headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } },
    )
  }

  if (isHiddenPrimaryPage(path)) {
    return NextResponse.redirect(new URL("/resale", request.url))
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    "/events/:path*", "/para-productores/:path*", "/dashboard/events/:path*",
    "/dashboard/venues/:path*", "/dashboard/team/:path*", "/team/:path*",
    "/api/checkout/:path*", "/api/mobile/events/:path*", "/api/mobile/checkout/:path*",
    "/api/promoter-leads/:path*", "/api/promoter/events/:path*", "/api/mobile/promoter/events/:path*",
    "/api/promoter/venues/:path*", "/api/mobile/promoter/venues/:path*",
    "/api/promoter/team/:path*", "/api/mobile/teams/:path*", "/api/team/:path*",
    "/api/resale/listings/:path*", "/api/mobile/resale/listings/:path*",
    "/api/resale/checkout/:path*", "/api/mobile/resale/checkout/:path*",
  ],
}
