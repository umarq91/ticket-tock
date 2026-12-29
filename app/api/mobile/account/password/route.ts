import {
  compare,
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
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import {
  changePasswordSchema,
} from "@/lib/validation/auth"

import {
  dbConnect,
} from "@/lib/dbConnect"

import PasswordResetToken from "@/models/PasswordResetToken"

import User from "@/models/User"
import { notifyUser } from "@/lib/notifications/sync"

export const runtime =
  "nodejs"

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function PATCH(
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

  try {
    const body =
      await request.json()

    const result =
      changePasswordSchema.safeParse(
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

    const user =
      await User.findOne({
        _id:
          authenticatedUser.id,

        accountStatus:
          "active",
      }).select(
        "+passwordHash sessionVersion",
      )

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

    if (!user.passwordHash) {
      return NextResponse.json(
        {
          success: false,

          code:
            "password_not_set",

          message:
            "This account does not currently have a password. Use the password reset process to create one.",

          errors: {
            currentPassword: [
              "This account does not currently have a password.",
            ],
          },
        },
        {
          status: 400,

          headers:
            mobileCorsHeaders,
        },
      )
    }

    const passwordMatches =
      await compare(
        result.data
          .currentPassword,

        user.passwordHash,
      )

    if (!passwordMatches) {
      return NextResponse.json(
        {
          success: false,

          message:
            "Your current password is incorrect",

          errors: {
            currentPassword: [
              "Your current password is incorrect",
            ],
          },
        },
        {
          status: 400,

          headers:
            mobileCorsHeaders,
        },
      )
    }

    user.passwordHash =
      await hash(
        result.data
          .newPassword,

        12,
      )

    user.sessionVersion =
      (
        user.sessionVersion ??
        0
      ) + 1

    await user.save()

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
          "Your password has been updated. Please sign in again.",

        requiresSignIn:
          true,
      },
      {
        headers:
          mobileCorsHeaders,
      },
    )
  } catch (error) {
    console.error(
      "Mobile password change failed:",
      error,
    )

    return NextResponse.json(
      {
        success: false,

        message:
          "We could not update your password",
      },
      {
        status: 500,

        headers:
          mobileCorsHeaders,
      },
    )
  }
}