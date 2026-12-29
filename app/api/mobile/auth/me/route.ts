// app/api/mobile/auth/me/route.ts

import {
  NextRequest,
  NextResponse,
} from "next/server"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

export const dynamic =
  "force-dynamic"

function responseHeaders() {
  return {
    "Access-Control-Allow-Origin":
      "*",

    "Access-Control-Allow-Methods":
      "GET, OPTIONS",

    "Access-Control-Allow-Headers":
      "Content-Type, Authorization",

    "Cache-Control":
      "no-store",

    Pragma:
      "no-cache",
  }
}

export async function GET(
  request:
    NextRequest,
) {
  try {
    const user =
      await requireMobileUser(
        request,
      )

    if (!user) {
      return NextResponse.json(
        {
          ok:
            false,

          error:
            "authentication_required",
        },

        {
          status:
            401,

          headers:
            responseHeaders(),
        },
      )
    }

    return NextResponse.json(
      {
        ok:
          true,

        user,
      },

      {
        status:
          200,

        headers:
          responseHeaders(),
      },
    )
  } catch (error) {
    console.error(
      "Mobile user lookup error:",

      error,
    )

    return NextResponse.json(
      {
        ok:
          false,

        error:
          "user_lookup_failed",
      },

      {
        status:
          500,

        headers:
          responseHeaders(),
      },
    )
  }
}

export function OPTIONS() {
  return new NextResponse(
    null,

    {
      status:
        204,

      headers:
        responseHeaders(),
    },
  )
}