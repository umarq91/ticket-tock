// app/api/mobile/auth/signin/route.ts

import {
  compare,
} from "bcryptjs"

import {
  NextRequest,
  NextResponse,
} from "next/server"

import {
  getClientIp,
} from "@/lib/getClientIp"

import {
  createRateLimitIdentifier,
  rateLimits,
} from "@/lib/rateLimit"

import {
  issueMobileSession,
} from "@/lib/mobile-auth/sessions"

import {
  signInSchema,
} from "@/lib/validation/auth"

import {
  dbConnect,
} from "@/lib/dbConnect"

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

function invalidCredentialsResponse() {
  return NextResponse.json(
    {
      ok:
        false,

      error:
        "invalid_credentials",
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
      return NextResponse.json(
        {
          ok:
            false,

          error:
            "invalid_request",
        },

        {
          status:
            400,

          headers:
            responseHeaders(),
        },
      )
    }

    const validationResult =
      signInSchema.safeParse(
        requestBody,
      )

    if (
      !validationResult.success
    ) {
      return invalidCredentialsResponse()
    }

    const {
      email,

      password,
    } =
      validationResult.data

    const clientIp =
      getClientIp(
        request,
      )

    const [
      ipLimitResult,

      emailLimitResult,
    ] =
      await Promise.all([
        rateLimits.signInIp.limit(
          createRateLimitIdentifier(
            "mobile-signin-ip",

            clientIp,
          ),
        ),

        rateLimits.signInEmail.limit(
          createRateLimitIdentifier(
            "mobile-signin-email",

            email,
          ),
        ),
      ])

    if (
      !ipLimitResult.success ||
      !emailLimitResult.success
    ) {
      return NextResponse.json(
        {
          ok:
            false,

          error:
            "too_many_attempts",
        },

        {
          status:
            429,

          headers: {
            ...responseHeaders(),

            "Retry-After":
              "60",
          },
        },
      )
    }

    await dbConnect()

    const user =
      await User.findOne({
        email,
      })
        .select(
          [
            "+passwordHash",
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
      !user.passwordHash
    ) {
      return invalidCredentialsResponse()
    }

    const passwordMatches =
      await compare(
        password,

        user.passwordHash,
      )

    if (
      !passwordMatches
    ) {
      return invalidCredentialsResponse()
    }

    if (
      user.accountStatus !==
      "active"
    ) {
      return invalidCredentialsResponse()
    }

    const userId =
      user._id.toString()

    const sessionVersion =
      user.sessionVersion ??
      0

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

          sessionVersion,
        },

        userAgent:
          request.headers.get(
            "user-agent",
          ),
      })

    await User.updateOne(
      {
        _id:
          user._id,
      },

      {
        $set: {
          lastLoginAt:
            new Date(),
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

          sessionVersion,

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
      "Mobile sign-in error:",

      error,
    )

    return NextResponse.json(
      {
        ok:
          false,

        error:
          "signin_failed",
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