import {
  createHash,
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

import EmailVerificationToken from "@/models/EmailVerificationToken"

import User from "@/models/User"

export const runtime =
  "nodejs"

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
      return invalidResponse()
    }

    const token =
      typeof body ===
        "object" &&
      body !== null &&
      "token" in body &&
      typeof body.token ===
        "string"
        ? body.token.trim()
        : ""

    if (!token) {
      return invalidResponse()
    }

    await dbConnect()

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

    const verificationToken =
      await EmailVerificationToken.findOne(
        {
          tokenHash,

          expiresAt: {
            $gt:
              new Date(),
          },
        },
      )

    if (!verificationToken) {
      return invalidResponse()
    }

    const user =
      await User.findById(
        verificationToken.userId,
      )

    if (!user) {
      await EmailVerificationToken.deleteOne(
        {
          _id:
            verificationToken._id,
        },
      )

      return invalidResponse()
    }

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

    await EmailVerificationToken.deleteMany(
      {
        userId:
          user._id,
      },
    )

    return NextResponse.json(
      {
        success: true,

        message:
          "Your email address has been verified",
      },
      {
        headers:
          mobileCorsHeaders,
      },
    )
  } catch (error) {
    console.error(
      "Mobile email verification failed:",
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

        headers:
          mobileCorsHeaders,
      },
    )
  }
}

function invalidResponse() {
  return NextResponse.json(
    {
      success: false,

      message:
        "This verification link is invalid or has expired",
    },
    {
      status: 400,

      headers:
        mobileCorsHeaders,
    },
  )
}