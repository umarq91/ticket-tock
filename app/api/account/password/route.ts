// app/api/account/password/route.ts

import {
  compare,
  hash,
} from "bcryptjs"
import {
  NextResponse,
} from "next/server"

import {
  auth,
} from "@/auth"
import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  changePasswordSchema,
} from "@/lib/validation/auth"
import PasswordResetToken from "@/models/PasswordResetToken"
import User from "@/models/User"
import { notifyUser } from "@/lib/notifications/sync"

export const runtime = "nodejs"

export async function PATCH(
  request: Request,
) {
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
            result.error.flatten()
              .fieldErrors,
        },
        {
          status: 400,
        },
      )
    }

    await dbConnect()

    const user =
      await User.findOne({
        _id:
          session.user.id,
        accountStatus:
          "active",
      }).select(
        "+passwordHash",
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
      (user.sessionVersion ?? 0) +
      1

    await user.save()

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
        "Your password has been updated. Please sign in again.",
      requiresSignIn: true,
    })
  } catch (error) {
    console.error(
      "Password change failed:",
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
      },
    )
  }
}