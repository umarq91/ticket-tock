// app/api/account/sign-out-everywhere/route.ts

import {
  NextResponse,
} from "next/server"

import { requireAppOrWebUser } from "@/lib/mobile-auth/requireAppOrWebUser"
import {
  dbConnect,
} from "@/lib/dbConnect"
import User from "@/models/User"
import { notifyUser } from "@/lib/notifications/sync"

export const runtime = "nodejs"

export async function POST(request: Request) {
  const authenticatedUser = await requireAppOrWebUser(request)

  if (!authenticatedUser?.id) {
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
    await dbConnect()

    const result =
      await User.updateOne(
        {
          _id:
            authenticatedUser.id,
          accountStatus:
            "active",
        },
        {
          $inc: {
            sessionVersion: 1,
          },
        },
      )

    if (
      result.matchedCount === 0
    ) {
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

    await notifyUser(authenticatedUser.id, {
      name: `signed-out:${Date.now()}`,
      type: "accountSignedOutEverywhere",
      href: "/account#security",
    })

    return NextResponse.json({
      success: true,
      message:
        "All sessions have been signed out",
    })
  } catch (error) {
    console.error(
      "Sign out everywhere failed:",
      error,
    )

    return NextResponse.json(
      {
        success: false,
        message:
          "We could not sign out your sessions",
      },
      {
        status: 500,
      },
    )
  }
}