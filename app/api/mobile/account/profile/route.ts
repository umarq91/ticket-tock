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
  updateProfileSchema,
} from "@/lib/validation/auth"

import {
  dbConnect,
} from "@/lib/dbConnect"

import User from "@/models/User"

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
      updateProfileSchema.safeParse(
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
      await User.findOneAndUpdate(
        {
          _id:
            authenticatedUser.id,

          accountStatus:
            "active",
        },
        {
          $set: {
            name:
              result.data.name,
          },
        },
        {
          new: true,

          runValidators:
            true,
        },
      )
        .select(
          [
            "name",
            "email",
            "image",
            "role",
            "accountStatus",
            "promoterStatus",
            "sessionVersion",
            "emailVerified",
          ].join(" "),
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

    return NextResponse.json(
      {
        success: true,

        message:
          "Your profile has been updated",

        user: {
          id:
            user._id.toString(),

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

          sessionVersion:
            user.sessionVersion ??
            0,

          emailVerified:
            user.emailVerified
              ? new Date(
                  user.emailVerified,
                ).toISOString()
              : null,
        },
      },
      {
        headers:
          mobileCorsHeaders,
      },
    )
  } catch (error) {
    console.error(
      "Mobile profile update failed:",
      error,
    )

    return NextResponse.json(
      {
        success: false,

        message:
          "We could not update your profile",
      },
      {
        status: 500,

        headers:
          mobileCorsHeaders,
      },
    )
  }
}