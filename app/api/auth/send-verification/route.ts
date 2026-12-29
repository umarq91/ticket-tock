// app/api/auth/send-verification/route.ts

import {
  NextResponse,
} from "next/server"

import {
  auth,
} from "@/auth"
import {
  sendEmailVerification,
} from "@/lib/auth/sendEmailVerification"
import {
  dbConnect,
} from "@/lib/dbConnect"
import User from "@/models/User"
import { createRateLimitIdentifier, getRateLimitHeaders, rateLimits } from "@/lib/rateLimit"

export const runtime = "nodejs"

export async function POST() {
  const session =
    await auth()

  if (!session?.user?.id) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Authentication required",
      },
      {
        status: 401,
      },
    )
  }

  const rateLimitResult =
    await rateLimits.verification.limit(
      createRateLimitIdentifier(
        "email-verification",
        session.user.id,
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
        headers:
          getRateLimitHeaders(
            rateLimitResult,
          ),
      },
    )
  }

  try {
    await dbConnect()

    const user =
      await User.findOne({
        _id:
          session.user.id,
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
        },
      )
    }

    if (user.emailVerified) {
      return NextResponse.json({
        success: true,
        message:
          "Your email address is already verified",
      })
    }

    await sendEmailVerification({
      userId:
        user._id.toString(),
      name: user.name,
      email: user.email,
    })

    return NextResponse.json({
      success: true,
      message:
        "A new verification email has been sent",
    })
  } catch (error) {
    console.error(
      "Sending verification email failed:",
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
      },
    )
  }
}