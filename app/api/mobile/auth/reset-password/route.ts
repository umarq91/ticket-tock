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
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  resetPasswordSchema,
} from "@/lib/validation/auth"

import {
  createRateLimitIdentifier,
  getRateLimitHeaders,
  rateLimits,
} from "@/lib/rateLimit"

import {
  getClientIp,
} from "@/lib/getClientIp"

import PasswordResetToken from "@/models/PasswordResetToken"

import User from "@/models/User"
import { notifyUser } from "@/lib/notifications/sync"

export const runtime =
  "nodejs"

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function POST(
  request: Request,
) {
  try {
    const clientIp =
      getClientIp(
        request,
      )

    const rateLimitResult =
      await rateLimits
        .resetPassword
        .limit(
          createRateLimitIdentifier(
            "mobile-reset-password",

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

          headers: {
            ...mobileCorsHeaders,

            ...getRateLimitHeaders(
              rateLimitResult,
            ),
          },
        },
      )
    }

    let body:
      unknown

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

          headers:
            mobileCorsHeaders,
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
            result.error
              .flatten()
              .fieldErrors,
        },
        {
          status: 400,

          headers:
            mobileCorsHeaders,
        },
      )
    }

    await dbConnect()

    const tokenHash =
      createHash(
        "sha256",
      )
        .update(
          result.data.token,
        )
        .digest(
          "hex",
        )

    const resetToken =
      await PasswordResetToken.findOne(
        {
          tokenHash,

          expiresAt: {
            $gt:
              new Date(),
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

          headers:
            mobileCorsHeaders,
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
            sessionVersion:
              1,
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

          headers:
            mobileCorsHeaders,
        },
      )
    }

    await PasswordResetToken.deleteMany(
      {
        userId:
          user._id,
      },
    )

    await notifyUser(user._id, {
      name: `password:${Date.now()}`,
      type: "accountPasswordChanged",
      href: "/account#security",
    })

    return NextResponse.json(
      {
        success: true,

        message:
          "Your password has been updated.",
      },
      {
        headers:
          mobileCorsHeaders,
      },
    )
  } catch (error) {
    console.error(
      "Mobile password reset failed:",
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

        headers:
          mobileCorsHeaders,
      },
    )
  }
}