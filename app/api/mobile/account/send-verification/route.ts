import {
  NextResponse,
} from "next/server"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import {
  sendEmailVerification,
} from "@/lib/auth/sendEmailVerification"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  createRateLimitIdentifier,
  getRateLimitHeaders,
  rateLimits,
} from "@/lib/rateLimit"

import User from "@/models/User"

export const runtime =
  "nodejs"

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function POST(
  request: Request,
) {
  const authenticatedUser =
    await requireMobileUser(
      request,
    )

  if (!authenticatedUser) {
    return NextResponse.json(
      {
        success: false,

        message:
          "Authentication required",
      },
      {
        status: 401,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  const rateLimitResult =
    await rateLimits.verification.limit(
      createRateLimitIdentifier(
        "mobile-email-verification",

        authenticatedUser.id,
      ),
    )

  if (!rateLimitResult.success) {
    return NextResponse.json(
      {
        success: false,

        message:
          "Too many verification emails requested. Please try again later.",
      },
      {
        status: 429,

        headers: {
          ...mobileCorsHeaders,

          ...getRateLimitHeaders(
            rateLimitResult,
          ),
        },
      },
    )
  }

  try {
    await dbConnect()

    const user =
      await User.findOne({
        _id:
          authenticatedUser.id,

        accountStatus:
          "active",
      })
        .select(
          "name email emailVerified",
        )
        .lean()

    if (!user) {
      return NextResponse.json(
        {
          success: false,

          message:
            "Account not found",
        },
        {
          status: 404,

          headers:
            mobileCorsHeaders,
        },
      )
    }

    if (user.emailVerified) {
      return NextResponse.json(
        {
          success: true,

          message:
            "Your email address is already verified",
        },
        {
          headers:
            mobileCorsHeaders,
        },
      )
    }

    await sendEmailVerification({
      userId:
        user._id.toString(),

      name:
        user.name,

      email:
        user.email,
    })

    return NextResponse.json(
      {
        success: true,

        message:
          "A new verification email has been sent",
      },
      {
        headers:
          mobileCorsHeaders,
      },
    )
  } catch (error) {
    console.error(
      "Sending mobile verification email failed:",
      error,
    )

    return NextResponse.json(
      {
        success: false,

        message:
          "We could not send the verification email",
      },
      {
        status: 500,

        headers:
          mobileCorsHeaders,
      },
    )
  }
}