// app/api/account/profile/route.ts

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
  updateProfileSchema,
} from "@/lib/validation/auth"
import User from "@/models/User"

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
      await User.findOneAndUpdate(
        {
          _id:
            session.user.id,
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
          runValidators: true,
        },
      )
        .select(
          "name email role",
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

    return NextResponse.json({
      success: true,
      message:
        "Your profile has been updated",
      user: {
        id:
          user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
      },
    })
  } catch (error) {
    console.error(
      "Profile update failed:",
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
      },
    )
  }
}