import {
  NextRequest,
  NextResponse,
} from "next/server"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  revokeMobileTokenFamily,
} from "@/lib/mobile-auth/sessions"

import {
  hashRefreshToken,
} from "@/lib/mobile-auth/tokens"

import MobileRefreshToken from "@/models/MobileRefreshToken"

import NativePushToken from "@/models/NativePushToken"

export const dynamic =
  "force-dynamic"

function responseHeaders() {
  return {
    "Access-Control-Allow-Origin":
      "*",

    "Access-Control-Allow-Methods":
      "POST, OPTIONS",

    "Access-Control-Allow-Headers":
      "Content-Type, Authorization",

    "Cache-Control":
      "no-store",

    Pragma:
      "no-cache",
  }
}

export async function POST(
  request:
    NextRequest,
) {
  try {
    let refreshToken:
      string | null =
      null

    let expoPushToken:
      string | null =
      null

    try {
      const body:
        unknown =
        await request.json()

      if (
        body &&
        typeof body ===
          "object"
      ) {
        if (
          "refreshToken" in
            body &&
          typeof body
            .refreshToken ===
            "string"
        ) {
          refreshToken =
            body.refreshToken
              .trim()
        }

        if (
          "expoPushToken" in
            body &&
          typeof body
            .expoPushToken ===
            "string"
        ) {
          expoPushToken =
            body.expoPushToken
              .trim()
        }
      }
    } catch {
      // Sign-out remains idempotent when the body is absent.
    }

    if (refreshToken) {
      await dbConnect()

      const tokenHash =
        hashRefreshToken(
          refreshToken,
        )

      const storedToken =
        await MobileRefreshToken.findOne({
          tokenHash,
        })
          .select(
            "familyId userId",
          )
          .lean()

      if (storedToken) {

        if (
          expoPushToken
        ) {
          await NativePushToken.updateOne(
            {
              userId:
                storedToken
                  .userId,

              expoPushToken,
            },
            {
              $set: {
                active:
                  false,
              },
            },
          )
        }

        await revokeMobileTokenFamily(
          storedToken.familyId,
        )
      }
    }

    return NextResponse.json(
      {
        ok:
          true,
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
      "Mobile sign-out error:",
      error,
    )

    return NextResponse.json(
      {
        ok:
          true,
      },
      {
        status:
          200,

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