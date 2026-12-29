// app/api/preferences/locale/route.ts

import {
  cookies,
} from "next/headers"
import {
  NextResponse,
} from "next/server"

import {
  currentLocale,
  isSupportedLocale,
  localeCookieName,
} from "@/i18n/config"

export async function POST(
  request: Request,
) {
  try {
    const body =
      await request.json()

    const locale =
      currentLocale(body.locale)

    if (
      !isSupportedLocale(
        locale,
      )
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Unsupported language",
        },
        {
          status: 400,
        },
      )
    }

    const cookieStore =
      await cookies()

    cookieStore.set(
      localeCookieName,
      locale,
      {
        httpOnly: false,
        secure:
          process.env.NODE_ENV ===
          "production",
        sameSite: "lax",
        maxAge:
          365 * 24 * 60 * 60,
        path: "/",
      },
    )

    return NextResponse.json({
      success: true,
      locale,
    })
  } catch {
    return NextResponse.json(
      {
        success: false,
        message:
          "Invalid language request",
      },
      {
        status: 400,
      },
    )
  }
}