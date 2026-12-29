// app/api/mobile/auth/refresh/route.ts

import {
  NextRequest,
  NextResponse,
} from "next/server"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  issueMobileSession,
  revokeMobileTokenFamily,
} from "@/lib/mobile-auth/sessions"

import {
  hashRefreshToken,
} from "@/lib/mobile-auth/tokens"

import MobileRefreshToken from "@/models/MobileRefreshToken"

import User from "@/models/User"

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

function invalidTokenResponse() {
  return NextResponse.json(
    {
      ok:
        false,

      error:
        "invalid_refresh_token",
    },

    {
      status:
        401,

      headers:
        responseHeaders(),
    },
  )
}

export async function POST(
  request:
    NextRequest,
) {
  try {
    let requestBody:
      unknown

    try {
      requestBody =
        await request.json()
    } catch {
      return invalidTokenResponse()
    }

    if (
      !requestBody ||
      typeof requestBody !==
        "object" ||
      !(
        "refreshToken" in
        requestBody
      ) ||
      typeof requestBody.refreshToken !==
        "string" ||
      requestBody.refreshToken.length <
        32
    ) {
      return invalidTokenResponse()
    }

    const refreshTokenHash =
      hashRefreshToken(
        requestBody.refreshToken,
      )

    await dbConnect()

    const now =
      new Date()

    const currentToken =
      await MobileRefreshToken.findOneAndUpdate(
        {
          tokenHash:
            refreshTokenHash,

          revokedAt:
            null,

          expiresAt: {
            $gt:
              now,
          },
        },

        {
          $set: {
            revokedAt:
              now,

            lastUsedAt:
              now,
          },
        },

        {
          new:
            false,
        },
      ).lean()

    if (!currentToken) {
      const reusedToken =
        await MobileRefreshToken.findOne({
          tokenHash:
            refreshTokenHash,
        })
          .select(
            "familyId revokedAt",
          )
          .lean()

      if (
        reusedToken?.revokedAt
      ) {
        await revokeMobileTokenFamily(
          reusedToken.familyId,
        )
      }

      return invalidTokenResponse()
    }

    const user =
      await User.findById(
        currentToken.userId,
      )
        .select(
          [
            "name",
            "email",
            "image",
            "role",
            "accountStatus",
            "promoterStatus",
            "sessionVersion",
            "emailVerified",
          ].join(
            " ",
          ),
        )
        .lean()

    const currentSessionVersion =
      user?.sessionVersion ??
      0

    if (
      !user ||
      user.accountStatus !==
        "active" ||
      currentToken.sessionVersion !==
        currentSessionVersion
    ) {
      await revokeMobileTokenFamily(
        currentToken.familyId,
      )

      return invalidTokenResponse()
    }

    const userId =
      user._id.toString()

    const session =
      await issueMobileSession({
        user: {
          id:
            userId,

          role:
            user.role,

          accountStatus:
            user.accountStatus,

          promoterStatus:
            user.promoterStatus,

          sessionVersion:
            currentSessionVersion,
        },

        familyId:
          currentToken.familyId,

        userAgent:
          request.headers.get(
            "user-agent",
          ),
      })

    await MobileRefreshToken.updateOne(
      {
        _id:
          currentToken._id,
      },

      {
        $set: {
          replacedByTokenHash:
            hashRefreshToken(
              session.refreshToken,
            ),
        },
      },
    )

    return NextResponse.json(
      {
        ok:
          true,

        user: {
          id:
            userId,

          name:
            user.name,

          email:
            user.email,

          image:
            user.image ??
            null,

          role:
            user.role,

          accountStatus:
            user.accountStatus,

          promoterStatus:
            user.promoterStatus,

          sessionVersion:
            currentSessionVersion,

          emailVerified:
            user.emailVerified
              ? new Date(
                  user.emailVerified,
                ).toISOString()
              : null,
        },

        session,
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
      "Mobile token refresh error:",

      error,
    )

    return NextResponse.json(
      {
        ok:
          false,

        error:
          "refresh_failed",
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