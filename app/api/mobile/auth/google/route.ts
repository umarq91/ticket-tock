import { PRIMARY_TICKETING_ENABLED } from "@/lib/features"
import {
  NextRequest,
  NextResponse,
} from "next/server"

import {
  z,
} from "zod"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  getPlatformFeeDefaults,
} from "@/lib/commerce/getPlatformFeeDefaults"

import {
  getClientIp,
} from "@/lib/getClientIp"

import {
  CURRENT_PROMOTER_TERMS_VERSION,
  CURRENT_TERMS_VERSION,
} from "@/lib/legal"

import {
  GoogleIdTokenError,
  verifyGoogleIdToken,
} from "@/lib/mobile-auth/google"

import {
  issueMobileSession,
} from "@/lib/mobile-auth/sessions"

import {
  createRateLimitIdentifier,
  rateLimits,
} from "@/lib/rateLimit"

import User from "@/models/User"
import {
  applyReferralOnSignup,
} from "@/lib/referrals/referralService"

export const dynamic =
  "force-dynamic"

export const runtime =
  "nodejs"

const googleSignInSchema =
  z.object({
    mode:
      z.literal(
        "signin",
      ),

    idToken:
      z
        .string()
        .trim()
        .min(1)
        .max(10000),
  })

const googleSignUpSchema =
  z
    .object({
      mode:
        z.literal(
          "signup",
        ),

      idToken:
        z
          .string()
          .trim()
          .min(1)
          .max(10000),

      role:
        z.enum([
          "customer",
          "promoter",
        ]),

      acceptedTerms:
        z.literal(true),

      acceptedPromoterTerms:
        z.boolean(),

      locale:
        z.enum([
          "en",
          "es",
          "pt-BR",
        ]),

      // TockMission: optional referral code from the sign-up form.
      referralCode:
        z.string().trim().max(32).nullish(),
    })
    .superRefine(
      (
        value,
        context,
      ) => {
        if (
          value.role ===
            "promoter" &&
          !value
            .acceptedPromoterTerms
        ) {
          context.addIssue({
            code:
              "custom",

            path: [
              "acceptedPromoterTerms",
            ],

            message:
              "Promoter terms must be accepted.",
          })
        }
      },
    )

const googleAuthSchema =
  z.discriminatedUnion(
    "mode",
    [
      googleSignInSchema,
      googleSignUpSchema,
    ],
  )

function responseHeaders() {
  return {
    "Access-Control-Allow-Origin":
      "*",

    "Access-Control-Allow-Methods":
      "POST, OPTIONS",

    "Access-Control-Allow-Headers":
      "Content-Type, Authorization",

    "Cache-Control":
      "no-store",

    Pragma:
      "no-cache",
  }
}

function errorResponse(
  error:
    string,
  status:
    number,
) {
  return NextResponse.json(
    {
      ok:
        false,

      error,
    },
    {
      status,

      headers:
        responseHeaders(),
    },
  )
}

export async function POST(
  request:
    NextRequest,
) {
  try {
    let requestBody:
      unknown

    try {
      requestBody =
        await request.json()
    } catch {
      return errorResponse(
        "invalid_request",
        400,
      )
    }

    const validationResult =
      googleAuthSchema.safeParse(
        requestBody,
      )

    if (
      !validationResult.success
    ) {
      return errorResponse(
        "invalid_request",
        400,
      )
    }

    const clientIp =
      getClientIp(
        request,
      )

    const ipLimitResult =
      await rateLimits
        .signInIp
        .limit(
          createRateLimitIdentifier(
            "mobile-google-ip",
            clientIp,
          ),
        )

    if (
      !ipLimitResult.success
    ) {
      return NextResponse.json(
        {
          ok:
            false,

          error:
            "too_many_attempts",
        },
        {
          status:
            429,

          headers: {
            ...responseHeaders(),

            "Retry-After":
              "60",
          },
        },
      )
    }

    let googleProfile:
      Awaited<
        ReturnType<
          typeof verifyGoogleIdToken
        >
      >

    try {
      googleProfile =
        await verifyGoogleIdToken(
          validationResult
            .data
            .idToken,
        )
    } catch (error) {
      if (
        error instanceof
          GoogleIdTokenError &&
        error.message ===
          "google_auth_not_configured"
      ) {
        console.error(
          "Mobile Google authentication is not configured.",
        )

        return errorResponse(
          "google_auth_not_configured",
          500,
        )
      }

      return errorResponse(
        "invalid_google_token",
        401,
      )
    }

    const emailLimitResult =
      await rateLimits
        .signInEmail
        .limit(
          createRateLimitIdentifier(
            "mobile-google-email",
            googleProfile.email,
          ),
        )

    if (
      !emailLimitResult.success
    ) {
      return NextResponse.json(
        {
          ok:
            false,

          error:
            "too_many_attempts",
        },
        {
          status:
            429,

          headers: {
            ...responseHeaders(),

            "Retry-After":
              "60",
          },
        },
      )
    }

    await dbConnect()

    const [
      userByGoogleId,
      userByEmail,
    ] =
      await Promise.all([
        User.findOne({
          googleId:
            googleProfile.sub,
        }),

        User.findOne({
          email:
            googleProfile.email,
        }),
      ])

    if (
      userByGoogleId &&
      userByEmail &&
      userByGoogleId._id.toString() !==
        userByEmail._id.toString()
    ) {
      return errorResponse(
        "google_account_conflict",
        409,
      )
    }

    let databaseUser =
      userByGoogleId ??
      userByEmail

    if (databaseUser) {
      if (
        databaseUser
          .accountStatus !==
        "active"
      ) {
        return errorResponse(
          "account_unavailable",
          403,
        )
      }

      if (
        databaseUser.googleId &&
        databaseUser.googleId !==
          googleProfile.sub
      ) {
        return errorResponse(
          "google_account_conflict",
          409,
        )
      }

      databaseUser.googleId =
        googleProfile.sub

      databaseUser.emailVerified =
        databaseUser
          .emailVerified ??
        new Date()

      databaseUser.lastLoginAt =
        new Date()

      if (
        !databaseUser.image &&
        googleProfile.picture
      ) {
        databaseUser.image =
          googleProfile.picture
      }

      if (
        databaseUser.role ===
          "promoter" &&
        databaseUser
          .promoterStatus ===
          "pending"
      ) {
        databaseUser.promoterStatus =
          "approved"
      }

      await databaseUser.save()
    } else {
      if (
        validationResult
          .data
          .mode !==
        "signup"
      ) {
        return errorResponse(
          "google_signup_required",
          404,
        )
      }

      const {
        role,
      } =
        validationResult.data

      if (!PRIMARY_TICKETING_ENABLED && role === "promoter") {
        return errorResponse("promoter_registration_disabled", 403)
      }

      const isPromoter =
        role ===
        "promoter"

      const acceptedAt =
        new Date()

      const promoterFeeDefaults =
        isPromoter
          ? await getPlatformFeeDefaults()
          : null

      databaseUser =
        await User.create({
          name:
            googleProfile.name ||
            googleProfile.email
              .split("@")[0],

          email:
            googleProfile.email,

          passwordHash:
            null,

          googleId:
            googleProfile.sub,

          role,

          accountStatus:
            "active",

          promoterStatus:
            isPromoter
              ? "approved"
              : "not_applicable",

          customerServiceFeeRateBps:
            promoterFeeDefaults
              ?.customerServiceFeeRateBps ??
            null,

          platformCommissionRateBps:
            promoterFeeDefaults
              ?.platformCommissionRateBps ??
            null,

          emailVerified:
            new Date(),

          image:
            googleProfile.picture ??
            null,

          lastLoginAt:
            new Date(),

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

          sessionVersion:
            0,

          stripeCustomerId:
            null,
        })

      // TockMission: own code + who referred them.
      await applyReferralOnSignup({
        userId:
          databaseUser._id,
        code:
          validationResult.data.mode === "signup"
            ? validationResult.data.referralCode
            : null,
        source:
          "signup_field",
      })
    }

    const userId =
      databaseUser._id.toString()

    const sessionVersion =
      databaseUser
        .sessionVersion ??
      0

    const session =
      await issueMobileSession({
        user: {
          id:
            userId,

          role:
            databaseUser.role,

          accountStatus:
            databaseUser
              .accountStatus,

          promoterStatus:
            databaseUser
              .promoterStatus,

          sessionVersion,
        },

        userAgent:
          request.headers.get(
            "user-agent",
          ),
      })

    return NextResponse.json(
      {
        ok:
          true,

        user: {
          id:
            userId,

          name:
            databaseUser.name,

          email:
            databaseUser.email,

          image:
            databaseUser.image ??
            null,

          role:
            databaseUser.role,

          accountStatus:
            databaseUser
              .accountStatus,

          promoterStatus:
            databaseUser
              .promoterStatus,

          sessionVersion,

          emailVerified:
            databaseUser
              .emailVerified
              ? databaseUser
                  .emailVerified
                  .toISOString()
              : null,
        },

        session,
      },
      {
        status:
          200,

        headers:
          responseHeaders(),
      },
    )
  } catch (error) {
    console.error(
      "Mobile Google authentication error:",
      error,
    )

    return errorResponse(
      "google_auth_failed",
      500,
    )
  }
}

export function OPTIONS() {
  return new NextResponse(
    null,
    {
      status:
        204,

      headers:
        responseHeaders(),
    },
  )
}