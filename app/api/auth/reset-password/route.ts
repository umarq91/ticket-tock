// app/api/auth/reset-password/route.ts

import {
  createHash,
} from "crypto"
import {
  hash,
} from "bcryptjs"
import {
  NextResponse,
} from "next/server"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  resetPasswordSchema,
} from "@/lib/validation/auth"
import PasswordResetToken from "@/models/PasswordResetToken"
import User from "@/models/User"
import { notifyUser } from "@/lib/notifications/sync"
import { createRateLimitIdentifier, getRateLimitHeaders, rateLimits } from "@/lib/rateLimit"
import { getClientIp } from "@/lib/getClientIp"

export const runtime = "nodejs"

export async function POST(
  request: Request,
) {
  try {
    let body: unknown

    const clientIp =
      getClientIp(request)

    const rateLimitResult =
      await rateLimits.resetPassword.limit(
        createRateLimitIdentifier(
          "reset-password",
          clientIp,
        ),
      )

    if (!rateLimitResult.success) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Too many password reset attempts. Please try again later.",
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
      body =
        await request.json()
    } catch {
      return NextResponse.json(
        {
          success: false,
          message:
            "The password reset request is invalid",
        },
        {
          status: 400,
        },
      )
    }

    const result =
      resetPasswordSchema.safeParse(
        body,
      )

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Please check the form",
          errors:
            result.error.flatten()
              .fieldErrors,
        },
        {
          status: 400,
        },
      )
    }

    await dbConnect()

    const tokenHash =
      createHash("sha256")
        .update(
          result.data.token,
        )
        .digest("hex")

    const resetToken =
      await PasswordResetToken.findOne(
        {
          tokenHash,
          expiresAt: {
            $gt: new Date(),
          },
        },
      )

    if (!resetToken) {
      return NextResponse.json(
        {
          success: false,
          message:
            "This password reset link is invalid or has expired.",
        },
        {
          status: 400,
        },
      )
    }

    const passwordHash =
      await hash(
        result.data.password,
        12,
      )

    const user =
      await User.findByIdAndUpdate(
        resetToken.userId,
        {
          $set: {
            passwordHash,
          },

          $inc: {
            sessionVersion: 1,
          },
        },
        {
          new: true,
        },
      )

    if (!user) {
      await PasswordResetToken.deleteOne(
        {
          _id:
            resetToken._id,
        },
      )

      return NextResponse.json(
        {
          success: false,
          message:
            "This password reset link is invalid or has expired.",
        },
        {
          status: 400,
        },
      )
    }

    await PasswordResetToken.deleteMany(
      {
        userId: user._id,
      },
    )

    await notifyUser(user._id, {
      name: `password:${Date.now()}`,
      type: "accountPasswordChanged",
      href: "/account#security",
    })

    return NextResponse.json({
      success: true,
      message:
        "Your password has been updated.",
    })
  } catch (error) {
    console.error(
      "Password reset failed:",
      error,
    )

    return NextResponse.json(
      {
        success: false,
        message:
          "We could not reset your password. Please try again.",
      },
      {
        status: 500,
      },
    )
  }
}