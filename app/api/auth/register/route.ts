// app/api/register/route.ts

import {
  isStagingDeployment,
} from "@/lib/deployment/environment"
import { hash } from "bcryptjs"
import { NextResponse } from "next/server"

import {
  isDisposableEmail,
} from "disposable-email-domains-js"

import { dbConnect } from "@/lib/dbConnect"
import {
  CURRENT_PROMOTER_TERMS_VERSION,
  CURRENT_TERMS_VERSION,
} from "@/lib/legal"
import {
  signUpSchema,
} from "@/lib/validation/auth"
import User from "@/models/User"
import { sendEmailVerification } from "@/lib/auth/sendEmailVerification"
import { createRateLimitIdentifier, getRateLimitHeaders, rateLimits } from "@/lib/rateLimit"
import { getClientIp } from "@/lib/getClientIp"
import { getPlatformFeeDefaults } from "@/lib/commerce/getPlatformFeeDefaults"
import {
  applyReferralOnSignup,
  checkReferralCodeForSignup,
} from "@/lib/referrals/referralService"
import {
  clearReferralCookie,
  readReferralCookie,
} from "@/lib/referrals/referralCookie"

export const runtime = "nodejs"

export async function POST(
  request: Request,
) {
  try {
    let requestBody: unknown

    try {
      requestBody =
        await request.json()
    } catch {
      return NextResponse.json(
        {
          success: false,
          message:
            "The registration request is invalid",
        },
        {
          status: 400,
        },
      )
    }

    const validationResult =
      signUpSchema.safeParse(
        requestBody,
      )

    if (!validationResult.success) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Please check the registration form",
          errors:
            validationResult.error.flatten()
              .fieldErrors,
        },
        {
          status: 400,
        },
      )
    }

    const {
      name,
      email,
      password,
      role,
      acceptedTerms,
      acceptedPromoterTerms,
      referralCode,
    } = validationResult.data

    const isPromoter =
      role === "promoter"

    if (!acceptedTerms) {
      return NextResponse.json(
        {
          success: false,
          message:
            "You must accept the platform terms to create an account",
          errors: {
            acceptedTerms: [
              "You must accept the platform terms",
            ],
          },
        },
        {
          status: 400,
        },
      )
    }

    if (
      isPromoter &&
      !acceptedPromoterTerms
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "You must accept the promoter terms to create a promoter account",
          errors: {
            acceptedPromoterTerms: [
              "You must accept the Promoter Agreement and Payout Policy",
            ],
          },
        },
        {
          status: 400,
        },
      )
    }

    const clientIp =
      getClientIp(request)

    const identifier =
      createRateLimitIdentifier(
        "registration",
        clientIp,
      )

    const rateLimitResult =
      await rateLimits.registration.limit(
        identifier,
      )

    if (!rateLimitResult.success) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Too many registration attempts. Please try again later.",
        },
        {
          status: 429,
          headers:
            getRateLimitHeaders(
              rateLimitResult,
            ),
        },
      )
    }

    if (
      isDisposableEmail(email)
    ) {
      return NextResponse.json(
        {
          success: false,
          code:
            "disposable_email_not_allowed",
          message:
            "Disposable email addresses are not permitted.",
          errors: {
            email: [
              "Disposable email addresses are not permitted.",
            ],
          },
        },
        {
          status: 400,
        },
      )
    }

    await dbConnect()

    await dbConnect()

    const existingUser =
      await User.findOne({
        email,
      })
        .select("_id")
        .lean()

    if (existingUser) {
      return NextResponse.json(
        {
          success: false,
          message:
            "An account with this email address already exists",
          errors: {
            email: [
              "An account with this email address already exists",
            ],
          },
        },
        {
          status: 409,
        },
      )
    }

    // TockMission: a code typed into the form must be valid (a code from a
    // link that no longer works is just ignored).
    const typedReferralCode =
      referralCode?.trim() ||
      null

    if (typedReferralCode) {
      const referralRefusal =
        await checkReferralCodeForSignup({
          code:
            typedReferralCode,
          email,
        })

      if (referralRefusal) {
        return NextResponse.json(
          {
            success: false,
            code:
              "referral_code_invalid",
            reason:
              referralRefusal,
            message:
              "This referral code can't be used",
            errors: {
              referralCode: [
                "This referral code can't be used",
              ],
            },
          },
          {
            status: 400,
          },
        )
      }
    }

    const passwordHash =
      await hash(
        password,
        12,
      )

    const acceptedAt =
      new Date()

    const promoterFeeDefaults =
      isPromoter
        ? await getPlatformFeeDefaults()
        : null

    const user =
      await User.create({
        name,
        email,
        passwordHash,
        role,
        accountStatus: "active",
        // The staging test site has no admin to approve promoters, so
        // promoters there are approved at sign-up. Never on live.
        promoterStatus: isPromoter
          ? isStagingDeployment()
            ? "approved"
            : "pending"
          : "not_applicable",
        customerServiceFeeRateBps:
          promoterFeeDefaults
            ?.customerServiceFeeRateBps ??
          null,

        platformCommissionRateBps:
          promoterFeeDefaults
            ?.platformCommissionRateBps ??
          null,
        emailVerified: null,
        image: null,
        lastLoginAt: null,
        acceptedTermsAt:
          acceptedAt,

        acceptedTermsVersion:
          CURRENT_TERMS_VERSION,

        acceptedPromoterTermsAt:
          isPromoter
            ? acceptedAt
            : null,

        acceptedPromoterTermsVersion:
          isPromoter
            ? CURRENT_PROMOTER_TERMS_VERSION
            : null,
      })

    {
      const linkReferral =
        typedReferralCode
          ? null
          : await readReferralCookie()

      await applyReferralOnSignup({
        userId:
          user._id,
        code:
          typedReferralCode ??
          linkReferral?.code,
        source:
          typedReferralCode
            ? "signup_field"
            : linkReferral?.source ??
            "link",
      })

      await clearReferralCookie()
    }

    try {
      await sendEmailVerification({
        userId:
          user._id.toString(),
        name: user.name,
        email: user.email,
      })
    } catch (emailError) {
      console.error(
        "Initial verification email failed:",
        emailError,
      )
    }

    return NextResponse.json(
      {
        success: true,
        message:
          "Your account has been created. Check your email to verify your address",
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          role: user.role,
          accountStatus:
            user.accountStatus,
          promoterStatus:
            user.promoterStatus,
        },
      },
      {
        status: 201,
      },
    )
  } catch (error) {
    const databaseError =
      error as {
        code?: number
      }

    if (
      databaseError.code === 11000
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "An account with this email address already exists",
          errors: {
            email: [
              "An account with this email address already exists",
            ],
          },
        },
        {
          status: 409,
        },
      )
    }

    console.error(
      "Registration failed:",
      error,
    )

    return NextResponse.json(
      {
        success: false,
        message:
          "We could not create your account. Please try again.",
      },
      {
        status: 500,
      },
    )
  }
}