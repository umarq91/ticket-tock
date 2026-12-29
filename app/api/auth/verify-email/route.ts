// app/api/auth/verify-email/route.ts

import {
  createHash,
} from "crypto"
import {
  NextResponse,
} from "next/server"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  verifyEmailSchema,
} from "@/lib/validation/auth"
import EmailVerificationToken from "@/models/EmailVerificationToken"
import User from "@/models/User"

export const runtime = "nodejs"

export async function POST(
  request: Request,
) {
  try {
    let body: unknown

    try {
      body =
        await request.json()
    } catch {
      return NextResponse.json(
        {
          success: false,
          message:
            "The verification request is invalid",
        },
        {
          status: 400,
        },
      )
    }

    const result =
      verifyEmailSchema.safeParse(
        body,
      )

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message:
            "This verification link is invalid",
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

    const verificationToken =
      await EmailVerificationToken.findOne(
        {
          tokenHash,
          expiresAt: {
            $gt: new Date(),
          },
        },
      )

    if (!verificationToken) {
      return NextResponse.json(
        {
          success: false,
          message:
            "This verification link is invalid or has expired",
        },
        {
          status: 400,
        },
      )
    }

    const user =
      await User.findById(
        verificationToken.userId,
      )

    if (user) {
      user.emailVerified =
        new Date()

      if (
        user.role ===
        "promoter" &&
        user.promoterStatus === "pending"
      ) {
        user.promoterStatus =
          "approved"
      }

      await user.save()
    }

    if (!user) {
      await EmailVerificationToken.deleteOne(
        {
          _id:
            verificationToken._id,
        },
      )

      return NextResponse.json(
        {
          success: false,
          message:
            "This verification link is invalid or has expired",
        },
        {
          status: 400,
        },
      )
    }

    await EmailVerificationToken.deleteMany(
      {
        userId: user._id,
      },
    )

    return NextResponse.json({
      success: true,
      message:
        "Your email address has been verified",
    })
  } catch (error) {
    console.error(
      "Email verification failed:",
      error,
    )

    return NextResponse.json(
      {
        success: false,
        message:
          "We could not verify your email address",
      },
      {
        status: 500,
      },
    )
  }
}