import { currentLocale } from "@/i18n/config"
import {
  createHash,
  randomBytes,
} from "crypto"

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
  sendPasswordResetEmail,
} from "@/lib/email"

import {
  forgotPasswordSchema,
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

export const runtime =
  "nodejs"

const GENERIC_RESPONSE = {
  success: true,

  message:
    "If an account exists for that email address, a reset link has been sent.",
}

type MobileLocale =
  | "en"
  | "es-MX"
  | "pt-BR"

function normalizeEmailLocale(
  locale: unknown,
):
  | "en"
  | "es"
  | "pt-BR" {
  if (
    currentLocale(locale) ===
    "es-MX"
  ) {
    return "es"
  }

  if (
    locale ===
    "pt-BR"
  ) {
    return "pt-BR"
  }

  return "en"
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function POST(
  request: Request,
) {
  try {
    let body:
      unknown

    try {
      body =
        await request.json()
    } catch {
      return NextResponse.json(
        GENERIC_RESPONSE,
        {
          headers:
            mobileCorsHeaders,
        },
      )
    }

    const result =
      forgotPasswordSchema.safeParse(
        body,
      )

    if (!result.success) {
      return NextResponse.json(
        GENERIC_RESPONSE,
        {
          headers:
            mobileCorsHeaders,
        },
      )
    }

    const requestedLocale =
      (
        body as {
          locale?:
            MobileLocale
        }
      ).locale

    const locale =
      normalizeEmailLocale(
        requestedLocale,
      )

    const clientIp =
      getClientIp(
        request,
      )

    const [
      ipLimitResult,
      emailLimitResult,
    ] =
      await Promise.all([
        rateLimits
          .forgotPasswordIp
          .limit(
            createRateLimitIdentifier(
              "mobile-forgot-password-ip",

              clientIp,
            ),
          ),

        rateLimits
          .forgotPasswordEmail
          .limit(
            createRateLimitIdentifier(
              "mobile-forgot-password-email",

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

          headers: {
            ...mobileCorsHeaders,

            ...getRateLimitHeaders(
              blockedResult,
            ),
          },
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
        {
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

    const token =
      randomBytes(
        32,
      ).toString(
        "hex",
      )

    const tokenHash =
      createHash(
        "sha256",
      )
        .update(
          token,
        )
        .digest(
          "hex",
        )

    const expiresAt =
      new Date(
        Date.now() +
          30 *
            60 *
            1000,
      )

    const resetToken =
      await PasswordResetToken.create(
        {
          userId:
            user._id,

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
      `${appUrl.replace(
        /\/$/,
        "",
      )}` +
      `/reset-password?token=${encodeURIComponent(
        token,
      )}`

    try {
      await sendPasswordResetEmail({
        email:
          user.email,

        name:
          user.name,

        resetUrl,

        locale,
      })
    } catch (emailError) {
      await PasswordResetToken.deleteOne(
        {
          _id:
            resetToken._id,
        },
      )

      console.error(
        "Mobile password reset email failed:",
        emailError,
      )
    }

    return NextResponse.json(
      GENERIC_RESPONSE,
      {
        headers:
          mobileCorsHeaders,
      },
    )
  } catch (error) {
    console.error(
      "Mobile forgot password failed:",
      error,
    )

    return NextResponse.json(
      GENERIC_RESPONSE,
      {
        headers:
          mobileCorsHeaders,
      },
    )
  }
}