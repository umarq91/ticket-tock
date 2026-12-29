// auth.ts

import NextAuth from "next-auth"
import { PRIMARY_TICKETING_ENABLED } from "@/lib/features"
import Credentials from "next-auth/providers/credentials"
import Google from "next-auth/providers/google"
import Apple from "next-auth/providers/apple"
import { compare } from "bcryptjs"

import { dbConnect } from "@/lib/dbConnect"
import {
    signInSchema,
} from "@/lib/validation/auth"
import User from "@/models/User"
import { createRateLimitIdentifier, rateLimits } from "./lib/rateLimit"
import { getClientIp } from "./lib/getClientIp"
import { cookies } from "next/headers"
import { safeCallbackUrl, DEFAULT_AFTER_SIGN_IN } from "./lib/auth/safeCallbackUrl"
import { getPlatformFeeDefaults } from "./lib/commerce/getPlatformFeeDefaults"
import { CURRENT_PROMOTER_TERMS_VERSION, CURRENT_TERMS_VERSION } from "./lib/legal"
import { applyReferralOnSignup } from "./lib/referrals/referralService"
import { clearReferralCookie, readReferralCookie } from "./lib/referrals/referralCookie"

interface OAuthIntent {
    role:
    | "customer"
    | "promoter"

    acceptedTerms: true

    acceptedPromoterTerms:
    boolean

    locale:
    | "en"
    | "es"
    | "pt-BR"

    createdAt: number
}

// A new Google or Apple account signing in (not up) is sent to sign up first.
// Keep where they were going (Auth.js holds it in its callback-url cookie
// while the provider is open), so after signing up they land back there,
// e.g. on the tickets they were buying.
async function signupRequiredUrl() {
    let callbackPath = DEFAULT_AFTER_SIGN_IN

    try {
        const cookieStore =
            await cookies()

        const raw =
            cookieStore.get("__Secure-authjs.callback-url")?.value ??
            cookieStore.get("authjs.callback-url")?.value

        if (raw) {
            const url =
                new URL(raw, "https://tickettock.app")

            callbackPath =
                safeCallbackUrl(`${url.pathname}${url.search}`)
        }
    } catch {
        // No usable cookie: plain sign-up.
    }

    return callbackPath === DEFAULT_AFTER_SIGN_IN
        ? "/signup?error=oauth_signup_required"
        : `/signup?error=oauth_signup_required&callbackUrl=${encodeURIComponent(callbackPath)}`
}

async function getOAuthIntent():
    Promise<
        OAuthIntent | null
    > {
    try {
        const cookieStore =
            await cookies()

        const encodedIntent =
            cookieStore.get(
                "tickettock_oauth_intent",
            )?.value

        if (!encodedIntent) {
            return null
        }

        const decodedIntent =
            JSON.parse(
                Buffer.from(
                    encodedIntent,
                    "base64url",
                ).toString("utf8"),
            ) as Partial<OAuthIntent>

        const role =
            decodedIntent.role

        const locale =
            decodedIntent.locale

        const createdAt =
            decodedIntent.createdAt

        if (!PRIMARY_TICKETING_ENABLED && role === "promoter") {
            return null
        }

        if (
            role !== "customer" &&
            role !== "promoter"
        ) {
            return null
        }

        if (
            locale !== "en" &&
            locale !== "es" &&
            locale !== "pt-BR"
        ) {
            return null
        }

        if (
            typeof createdAt !==
            "number" ||
            Date.now() - createdAt >
            10 * 60 * 1000
        ) {
            return null
        }

        if (
            decodedIntent
                .acceptedTerms !==
            true
        ) {
            return null
        }

        if (
            role === "promoter" &&
            decodedIntent
                .acceptedPromoterTerms !==
            true
        ) {
            return null
        }

        return {
            role,
            locale,
            createdAt,
            acceptedTerms: true,
            acceptedPromoterTerms:
                role === "promoter",
        }
    } catch {
        return null
    }
}

export const {
    handlers,
    auth,
    signIn,
    signOut,
} = NextAuth({
    session: {
        strategy: "jwt",
        maxAge:
            30 * 24 * 60 * 60,
    },

    pages: {
        signIn: "/signin",
        error: "/auth/error",
    },

    providers: [
        Google,
        Apple,

        Credentials({
            name: "Email and password",

            credentials: {
                email: {
                    label: "Email",
                    type: "email",
                },

                password: {
                    label: "Password",
                    type: "password",
                },
            },

            async authorize(
                credentials,
                request,
            ) {
                const validationResult =
                    signInSchema.safeParse(
                        credentials,
                    )

                if (
                    !validationResult.success
                ) {
                    return null
                }

                const {
                    email,
                    password,
                } = validationResult.data

                const clientIp =
                    getClientIp(request)

                const [
                    ipLimitResult,
                    emailLimitResult,
                ] = await Promise.all([
                    rateLimits.signInIp.limit(
                        createRateLimitIdentifier(
                            "signin-ip",
                            clientIp,
                        ),
                    ),

                    rateLimits.signInEmail.limit(
                        createRateLimitIdentifier(
                            "signin-email",
                            email,
                        ),
                    ),
                ])

                if (
                    !ipLimitResult.success ||
                    !emailLimitResult.success
                ) {
                    return null
                }

                await dbConnect()

                const user =
                    await User.findOne({
                        email,
                    })
                        .select(
                            "+passwordHash",
                        )
                        .lean()

                if (
                    !user ||
                    !user.passwordHash
                ) {
                    return null
                }

                const passwordMatches =
                    await compare(
                        password,
                        user.passwordHash,
                    )

                if (!passwordMatches) {
                    return null
                }

                if (
                    user.accountStatus !==
                    "active"
                ) {
                    return null
                }

                await User.updateOne(
                    {
                        _id: user._id,
                    },
                    {
                        $set: {
                            lastLoginAt:
                                new Date(),
                        },
                    },
                )

                return {
                    id: user._id.toString(),
                    name: user.name,
                    email: user.email,
                    image:
                        user.image ?? null,
                    role: user.role,
                    accountStatus:
                        user.accountStatus,
                    promoterStatus:
                        user.promoterStatus,
                    sessionVersion:
                        user.sessionVersion ?? 0,
                }
            },
        }),
    ],

    callbacks: {
        async signIn({
            user: authUser,
            account,
            profile,
        }) {
            if (
                account?.provider ===
                "apple"
            ) {
                const appleProfile =
                    profile as {
                        sub?: string
                        email?: string

                        email_verified?:
                        | boolean
                        | string

                        user?: {
                            name?: {
                                firstName?: string
                                lastName?: string
                            }

                            email?: string
                        }
                    }

                if (
                    !appleProfile.sub ||
                    !appleProfile.email
                ) {
                    return false
                }

                const emailVerified =
                    appleProfile.email_verified ===
                    true ||
                    appleProfile.email_verified ===
                    "true"

                if (!emailVerified) {
                    return false
                }

                await dbConnect()

                const normalizedEmail =
                    appleProfile.email
                        .trim()
                        .toLowerCase()

                const appleFullName =
                    [
                        appleProfile
                            .user
                            ?.name
                            ?.firstName,

                        appleProfile
                            .user
                            ?.name
                            ?.lastName,
                    ]
                        .filter(
                            (
                                value,
                            ): value is string =>
                                typeof value ===
                                "string" &&
                                value
                                    .trim()
                                    .length >
                                0,
                        )
                        .map(
                            value =>
                                value.trim(),
                        )
                        .join(" ")
                        .trim()

                const authUserName =
                    authUser.name
                        ?.trim() ??
                    ""

                const safeAuthUserName =
                    authUserName &&
                        authUserName
                            .toLowerCase() !==
                        normalizedEmail
                        ? authUserName
                        : ""

                const userByAppleId =
                    await User.findOne({
                        appleId:
                            appleProfile.sub,
                    })

                const userByEmail =
                    await User.findOne({
                        email:
                            normalizedEmail,
                    })

                if (
                    userByAppleId &&
                    userByEmail &&
                    userByAppleId._id.toString() !==
                    userByEmail._id.toString()
                ) {
                    return false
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
                        return false
                    }

                    if (
                        databaseUser.appleId &&
                        databaseUser.appleId !==
                        appleProfile.sub
                    ) {
                        return false
                    }

                    databaseUser.appleId =
                        appleProfile.sub

                    databaseUser.emailVerified =
                        databaseUser
                            .emailVerified ??
                        new Date()

                    databaseUser.lastLoginAt =
                        new Date()

                    if (
                        databaseUser.role ===
                        "promoter" &&
                        databaseUser
                            .promoterStatus ===
                        "pending"
                    ) {
                        databaseUser
                            .promoterStatus =
                            "approved"
                    }

                    await databaseUser.save()
                } else {
                    const intent =
                        await getOAuthIntent()

                    if (!intent) {
                        return await signupRequiredUrl()
                    }

                    const isPromoter =
                        intent.role ===
                        "promoter"

                    const acceptedAt =
                        new Date()

                    const promoterFeeDefaults =
                        isPromoter
                            ? await getPlatformFeeDefaults()
                            : null

                    const providedName =
                        appleFullName ||
                        safeAuthUserName

                    const resolvedName =
                        providedName.length >= 2
                            ? providedName.slice(
                                0,
                                80,
                            )
                            : "Apple User"

                    databaseUser =
                        await User.create({
                            name:
                                resolvedName,

                            email:
                                normalizedEmail,

                            passwordHash:
                                null,

                            googleId:
                                null,

                            appleId:
                                appleProfile.sub,

                            role:
                                intent.role,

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

                            sessionVersion:
                                0,

                            stripeCustomerId:
                                null,
                        })

                    // TockMission: own code + who referred them (link or typed code).
                    {
                        const referral =
                            await readReferralCookie()

                        await applyReferralOnSignup({
                            userId:
                                databaseUser._id,
                            code:
                                referral?.code,
                            source:
                                referral?.source ??
                                "link",
                        })

                        if (referral) {
                            await clearReferralCookie()
                        }
                    }
                }

                authUser.id =
                    databaseUser._id.toString()

                authUser.name =
                    databaseUser.name

                authUser.email =
                    databaseUser.email

                authUser.image =
                    databaseUser.image

                authUser.role =
                    databaseUser.role

                authUser.accountStatus =
                    databaseUser.accountStatus

                authUser.promoterStatus =
                    databaseUser.promoterStatus

                authUser.sessionVersion =
                    databaseUser
                        .sessionVersion ?? 0

                return true
            }

            if (
                account?.provider !==
                "google"
            ) {
                return true
            }

            const googleProfile =
                profile as {
                    sub?: string
                    email?: string
                    email_verified?:
                    boolean
                    name?: string
                    picture?: string
                }

            if (
                !googleProfile.sub ||
                !googleProfile.email ||
                googleProfile
                    .email_verified !==
                true
            ) {
                return false
            }

            await dbConnect()

            const normalizedEmail =
                googleProfile.email
                    .trim()
                    .toLowerCase()

            let databaseUser =
                await User.findOne({
                    $or: [
                        {
                            googleId:
                                googleProfile.sub,
                        },
                        {
                            email:
                                normalizedEmail,
                        },
                    ],
                })

            if (databaseUser) {
                if (
                    databaseUser
                        .accountStatus !==
                    "active"
                ) {
                    return false
                }

                if (
                    databaseUser.googleId &&
                    databaseUser.googleId !==
                    googleProfile.sub
                ) {
                    return false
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
                const intent =
                    await getOAuthIntent()

                if (!intent) {
                    return await signupRequiredUrl()
                }

                const isPromoter =
                    intent.role ===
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
                            googleProfile.name?.trim() ||
                            authUser.name?.trim() ||
                            normalizedEmail
                                .split("@")[0],

                        email:
                            normalizedEmail,

                        passwordHash:
                            null,

                        googleId:
                            googleProfile.sub,

                        role:
                            intent.role,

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
                            authUser.image ??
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

                        sessionVersion: 0,

                        stripeCustomerId:
                            null,
                    })

                // TockMission: own code + who referred them (link or typed code).
                {
                    const referral =
                        await readReferralCookie()

                    await applyReferralOnSignup({
                        userId:
                            databaseUser._id,
                        code:
                            referral?.code,
                        source:
                            referral?.source ??
                            "link",
                    })

                    if (referral) {
                        await clearReferralCookie()
                    }
                }
            }

            authUser.id =
                databaseUser._id.toString()

            authUser.name =
                databaseUser.name

            authUser.email =
                databaseUser.email

            authUser.image =
                databaseUser.image

            authUser.role =
                databaseUser.role

            authUser.accountStatus =
                databaseUser.accountStatus

            authUser.promoterStatus =
                databaseUser.promoterStatus

            authUser.sessionVersion =
                databaseUser
                    .sessionVersion ?? 0

            return true
        },

        async jwt({
            token,
            user,
        }) {
            if (user) {
                token.id =
                    user.id

                token.role =
                    user.role

                token.accountStatus =
                    user.accountStatus

                token.promoterStatus =
                    user.promoterStatus

                token.sessionVersion =
                    user.sessionVersion

                return token
            }

            if (
                typeof token.id !==
                "string"
            ) {
                return token
            }

            await dbConnect()

            const currentUser =
                await User.findById(
                    token.id,
                )
                    .select(
                        [
                            "role",
                            "accountStatus",
                            "promoterStatus",
                            "sessionVersion",
                        ].join(" "),
                    )
                    .lean()

            if (
                !currentUser ||
                currentUser.accountStatus !==
                "active" ||
                currentUser.sessionVersion !==
                token.sessionVersion
            ) {
                token.id =
                    undefined

                token.role =
                    undefined

                token.accountStatus =
                    undefined

                token.promoterStatus =
                    undefined

                token.sessionVersion =
                    undefined

                return token
            }

            token.role =
                currentUser.role

            token.accountStatus =
                currentUser.accountStatus

            token.promoterStatus =
                currentUser.promoterStatus

            return token
        },

        async session({
            session,
            token,
        }) {
            if (
                session.user &&
                typeof token.id ===
                "string" &&
                typeof token.role ===
                "string" &&
                typeof token.accountStatus ===
                "string" &&
                typeof token.promoterStatus ===
                "string" &&
                typeof token.sessionVersion ===
                "number"
            ) {
                session.user.id =
                    token.id

                session.user.role =
                    token.role as
                    typeof session.user.role

                session.user.accountStatus =
                    token.accountStatus as
                    typeof session.user.accountStatus

                session.user.promoterStatus =
                    token.promoterStatus as
                    typeof session.user.promoterStatus

                session.user.sessionVersion =
                    token.sessionVersion
            }

            return session
        },
    },
})