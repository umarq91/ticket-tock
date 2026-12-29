// api/mobile/auth/send-verification
//
// The app's "Send another email" button: resends the email-verification
// link to the signed-in user, with the same rate limit as the website.

import {
  NextResponse,
} from "next/server"

import {
  sendEmailVerification,
} from "@/lib/auth/sendEmailVerification"
import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"
import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"
import {
  createRateLimitIdentifier,
  getRateLimitHeaders,
  rateLimits,
} from "@/lib/rateLimit"
import User from "@/models/User"

export const runtime = "nodejs"

function respond(
  body: Record<string, unknown>,
  status = 200,
  extraHeaders: Record<string, string> = {},
) {
  return NextResponse.json(
    body,
    {
      status,
      headers: {
        ...mobileCorsHeaders,
        ...extraHeaders,
      },
    },
  )
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function POST(
  request: Request,
) {
  const mobileUser =
    await requireMobileUser(
      request,
    )

  if (!mobileUser) {
    return respond(
      {
        ok: false,
        error:
          "authentication_required",
      },
      401,
    )
  }

  const rateLimitResult =
    await rateLimits.verification.limit(
      createRateLimitIdentifier(
        "email-verification",
        mobileUser.id,
      ),
    )

  if (!rateLimitResult.success) {
    return respond(
      {
        ok: false,
        error: "too_many_requests",
      },
      429,
      getRateLimitHeaders(
        rateLimitResult,
      ),
    )
  }

  try {
    await dbConnect()

    const user =
      await User.findOne({
        _id: mobileUser.id,
        accountStatus: "active",
      })
        .select(
          "name email emailVerified",
        )
        .lean()

    if (!user) {
      return respond(
        {
          ok: false,
          error: "account_not_found",
        },
        404,
      )
    }

    if (user.emailVerified) {
      return respond({
        ok: true,
        status: "already_verified",
      })
    }

    await sendEmailVerification({
      userId:
        user._id.toString(),
      name: user.name,
      email: user.email,
    })

    return respond({
      ok: true,
      status: "sent",
    })
  } catch (error) {
    console.error(
      "Mobile verification email failed:",
      error,
    )

    return respond(
      {
        ok: false,
        error: "send_failed",
      },
      500,
    )
  }
}
