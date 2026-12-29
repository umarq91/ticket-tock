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
    AppleIdTokenError,
    verifyAppleIdToken,
} from "@/lib/mobile-auth/apple"

import {
    issueMobileSession,
} from "@/lib/mobile-auth/sessions"

import {
    createRateLimitIdentifier,
    rateLimits,
} from "@/lib/rateLimit"

import User from "@/models/User"
import {
    isStagingDeployment,
} from "@/lib/deployment/environment"
import {
  applyReferralOnSignup,
} from "@/lib/referrals/referralService"

export const dynamic =
    "force-dynamic"

export const runtime =
    "nodejs"

const appleSignInSchema =
    z.object({
        mode:
            z.literal(
                "signin",
            ),

        identityToken:
            z
                .string()
                .trim()
                .min(1)
                .max(10000),
    })

const appleSignUpSchema =
    z
        .object({
            mode:
                z.literal(
                    "signup",
                ),

            identityToken:
                z
                    .string()
                    .trim()
                    .min(1)
                    .max(10000),

            name:
                z
                    .string()
                    .trim()
                    .min(2)
                    .max(80)
                    .nullable(),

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

const appleAuthSchema =
    z.discriminatedUnion(
        "mode",
        [
            appleSignInSchema,
            appleSignUpSchema,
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
            appleAuthSchema.safeParse(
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
                        "mobile-apple-ip",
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

        let appleProfile:
            Awaited<
                ReturnType<
                    typeof verifyAppleIdToken
                >
            >

        try {
            appleProfile =
                await verifyAppleIdToken(
                    validationResult
                        .data
                        .identityToken,
                )
        } catch (error) {
            if (
                error instanceof
                AppleIdTokenError &&
                error.message ===
                "apple_auth_not_configured"
            ) {
                console.error(
                    "Mobile Apple authentication is not configured.",
                )

                return errorResponse(
                    "apple_auth_not_configured",
                    500,
                )
            }

            const detail =
                error instanceof
                    AppleIdTokenError
                    ? error.detail
                    : undefined

            console.warn(
                "Mobile Apple token refused:",
                detail ??
                "no detail",
            )

            // The test app shows the error code, so on the test site the
            // reason rides along to trace sign-in problems. Live is unchanged.
            return errorResponse(
                isStagingDeployment() &&
                    detail
                    ? `invalid_apple_token: ${detail}`
                    : "invalid_apple_token",
                401,
            )
        }

        const emailLimitResult =
            await rateLimits
                .signInEmail
                .limit(
                    createRateLimitIdentifier(
                        "mobile-apple-account",
                        appleProfile.email ??
                        appleProfile.sub,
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

        const userByAppleId =
            await User.findOne({
                appleId:
                    appleProfile.sub,
            })

        const userByEmail =
            appleProfile.email
                ? await User.findOne({
                    email:
                        appleProfile.email,
                })
                : null

        if (
            userByAppleId &&
            userByEmail &&
            userByAppleId._id.toString() !==
            userByEmail._id.toString()
        ) {
            return errorResponse(
                "apple_account_conflict",
                409,
            )
        }

        let databaseUser =
            userByAppleId ??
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
                databaseUser.appleId &&
                databaseUser.appleId !==
                appleProfile.sub
            ) {
                return errorResponse(
                    "apple_account_conflict",
                    409,
                )
            }

            databaseUser.appleId =
                appleProfile.sub

            if (
                appleProfile.emailVerified
            ) {
                databaseUser.emailVerified =
                    databaseUser
                        .emailVerified ??
                    new Date()
            }

            databaseUser.lastLoginAt =
                new Date()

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
                    "apple_signup_required",
                    404,
                )
            }

            if (
                !appleProfile.email ||
                !appleProfile.emailVerified
            ) {
                return errorResponse(
                    "apple_email_required",
                    400,
                )
            }

            const {
                role,
                name,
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

            const resolvedName =
                name?.trim() ||
                appleProfile.email
                    .split("@")[0]

            databaseUser =
                await User.create({
                    name:
                        resolvedName,

                    email:
                        appleProfile.email,

                    passwordHash:
                        null,

                    googleId:
                        null,

                    appleId:
                        appleProfile.sub,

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

                    createdAt:
                        acceptedAt,

                    updatedAt:
                        acceptedAt,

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
                .sessionVersion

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

                    role:
                        databaseUser.role,

                    accountStatus:
                        databaseUser
                            .accountStatus,

                    promoterStatus:
                        databaseUser
                            .promoterStatus,

                    image:
                        databaseUser.image ??
                        null,

                    emailVerified:
                        databaseUser
                            .emailVerified
                            ?.toISOString() ??
                        null,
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
            "Mobile Apple authentication failed:",
            error,
        )

        return errorResponse(
            "apple_auth_failed",
            500,
        )
    }
}

export async function OPTIONS() {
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