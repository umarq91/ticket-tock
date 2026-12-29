// lib/auth/sendEmailVerification.ts

import "server-only"

import {
  createHash,
  randomBytes,
} from "crypto"
import {
  Types,
} from "mongoose"

import {
  isEmailDeliveryAllowed,
  isStagingDeployment,
} from "@/lib/deployment/environment"
import {
  requestEmailLocale,
  sendVerificationEmail,
} from "@/lib/email"
import User from "@/models/User"
import EmailVerificationToken from "@/models/EmailVerificationToken"

interface SendEmailVerificationInput {
  userId: string
  name: string
  email: string
}

export async function sendEmailVerification({
  userId,
  name,
  email,
}: SendEmailVerificationInput) {
  // The staging test site sends email only to allowlisted addresses, so a
  // verification link would never arrive. There, the account is verified
  // straight away instead (as clicking the link would). Never on live.
  if (
    isStagingDeployment() &&
    !isEmailDeliveryAllowed(email)
  ) {
    const user =
      await User.findById(userId)

    if (user && !user.emailVerified) {
      user.emailVerified =
        new Date()

      if (
        user.role ===
          "promoter" &&
        user.promoterStatus ===
          "pending"
      ) {
        user.promoterStatus =
          "approved"
      }

      await user.save()
    }

    return
  }

  const locale =
    await requestEmailLocale()

  const objectId =
    new Types.ObjectId(
      userId,
    )

  await EmailVerificationToken.deleteMany(
    {
      userId: objectId,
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
      24 * 60 * 60 * 1000,
    )

  const verificationToken =
    await EmailVerificationToken.create(
      {
        userId: objectId,
        tokenHash,
        expiresAt,
      },
    )

  const appUrl =
    process.env
      .NEXT_PUBLIC_APP_URL

  if (!appUrl) {
    await EmailVerificationToken.deleteOne(
      {
        _id:
          verificationToken._id,
      },
    )

    throw new Error(
      "NEXT_PUBLIC_APP_URL is not configured",
    )
  }

  const verificationUrl =
    `${appUrl.replace(/\/$/, "")}` +
    `/verify-email?token=${token}`

  try {
    await sendVerificationEmail(
      {
        email,
        name,
        verificationUrl,
        locale
      },
    )
  } catch (error) {
    await EmailVerificationToken.deleteOne(
      {
        _id:
          verificationToken._id,
      },
    )

    throw error
  }
}