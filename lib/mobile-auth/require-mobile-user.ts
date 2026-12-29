// lib/mobile-auth/require-mobile-user.ts

import "server-only"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  verifyMobileAccessToken,
} from "@/lib/mobile-auth/tokens"

import User from "@/models/User"

export async function requireMobileUser(
  request:
    Request,
) {
  const authorization =
    request.headers.get(
      "authorization",
    )

  if (
    !authorization?.startsWith(
      "Bearer ",
    )
  ) {
    return null
  }

  const accessToken =
    authorization
      .slice(
        "Bearer ".length,
      )
      .trim()

  if (!accessToken) {
    return null
  }

  try {
    const token =
      await verifyMobileAccessToken(
        accessToken,
      )

    await dbConnect()

    const user =
      await User.findById(
        token.id,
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

    if (
      !user ||
      user.accountStatus !==
        "active" ||
      user.sessionVersion !==
        token.sessionVersion
    ) {
      return null
    }

    return {
      id:
        user._id.toString(),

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
        user.sessionVersion ??
        0,

      emailVerified:
        user.emailVerified
          ? new Date(
              user.emailVerified,
            ).toISOString()
          : null,
    }
  } catch {
    return null
  }
}