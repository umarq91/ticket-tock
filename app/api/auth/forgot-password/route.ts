// app/api/auth/forgot-password/route.ts

import {
  createHash,
  randomBytes,
} from "crypto"
import {
  NextResponse,
} from "next/server"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  requestEmailLocale,
  sendPasswordResetEmail,
} from "@/lib/email"
import {
  forgotPasswordSchema,
} from "@/lib/validation/auth"
import PasswordResetToken from "@/models/PasswordResetToken"
import User from "@/models/User"
import { createRateLimitIdentifier, getRateLimitHeaders, rateLimits } from "@/lib/rateLimit"
import { getClientIp } from "@/lib/getClientIp"

export const runtime = "nodejs"

const GENERIC_RESPONSE = {
  success: true,
  message:
    "If an account exists for that email address, a reset link has been sent.",
}

export async function POST(
  request: Request,
) {

  const locale =
    await requestEmailLocale()

  try {
    let body: unknown

    try {
      body =
        await request.json()
    } catch {
      return NextResponse.json(
        GENERIC_RESPONSE,
      )
    }

    const result =
      forgotPasswordSchema.safeParse(
        body,
      )

    if (!result.success) {
      return NextResponse.json(
        GENERIC_RESPONSE,
      )
    }

    const clientIp =
      getClientIp(request)

    const [
      ipLimitResult,
      emailLimitResult,
    ] = await Promise.all([
      rateLimits.forgotPasswordIp.limit(
        createRateLimitIdentifier(
          "forgot-password-ip",
          clientIp,
        ),
      ),

      rateLimits.forgotPasswordEmail.limit(
        createRateLimitIdentifier(
          "forgot-password-email",
          result.data.email,
        ),
      ),
    ])

    const blockedResult =
      !ipLimitResult.success
        ? ipLimitResult
        : !emailLimitResult.success
          ? emailLimitResult
          : null

    if (blockedResult) {
      return NextResponse.json(
        GENERIC_RESPONSE,
        {
          status: 429,
          headers:
            getRateLimitHeaders(
              blockedResult,
            ),
        },
      )
    }

    await dbConnect()

    const user =
      await User.findOne({
        email:
          result.data.email,
      })
        .select(
          "_id name email accountStatus",
        )
        .lean()

    if (
      !user ||
      user.accountStatus ===
      "suspended"
    ) {
      return NextResponse.json(
        GENERIC_RESPONSE,
      )
    }

    await PasswordResetToken.deleteMany(
      {
        userId: user._id,
      },
    )

    const token =
      randomBytes(
        32,
      ).toString("hex")

    const tokenHash =
      createHash("sha256")
        .update(token)
        .digest("hex")

    const expiresAt =
      new Date(
        Date.now() +
        30 * 60 * 1000,
      )

    const resetToken =
      await PasswordResetToken.create(
        {
          userId: user._id,
          tokenHash,
          expiresAt,
        },
      )

    const appUrl =
      process.env
        .NEXT_PUBLIC_APP_URL

    if (!appUrl) {
      throw new Error(
        "NEXT_PUBLIC_APP_URL is not configured",
      )
    }

    const resetUrl =
      `${appUrl.replace(/\/$/, "")}` +
      `/reset-password?token=${token}`

    try {
      await sendPasswordResetEmail(
        {
          email: user.email,
          name: user.name,
          resetUrl,
          locale
        },
      )
    } catch (emailError) {
      await PasswordResetToken.deleteOne(
        {
          _id:
            resetToken._id,
        },
      )

      console.error(
        "Password reset email failed:",
        emailError,
      )
    }

    return NextResponse.json(
      GENERIC_RESPONSE,
    )
  } catch (error) {
    console.error(
      "Forgot password failed:",
      error,
    )

    return NextResponse.json(
      GENERIC_RESPONSE,
    )
  }
}