import "server-only"

import {
    isStagingDeployment,
} from "@/lib/deployment/environment"

import {
    createRemoteJWKSet,
    decodeJwt,
    jwtVerify,
    type JWTPayload,
} from "jose"

const APPLE_ISSUER =
    "https://appleid.apple.com"

const APPLE_JWKS =
    createRemoteJWKSet(
        new URL(
            "https://appleid.apple.com/auth/keys",
        ),
    )

interface AppleIdTokenPayload
    extends JWTPayload {
    sub:
    string

    email?:
    string

    email_verified?:
    boolean | string

    is_private_email?:
    boolean | string
}

export interface VerifiedAppleProfile {
    sub:
    string

    email:
    string | null

    emailVerified:
    boolean

    isPrivateEmail:
    boolean
}

export class AppleIdTokenError
    extends Error {
    constructor(
        message:
            | "apple_auth_not_configured"
            | "invalid_apple_token",
        // Why the token was refused, without the token itself: the failed
        // check and the app ID (aud) the token was issued for. Logged, and
        // shown in the test app on the test site.
        readonly detail?:
            string,
    ) {
        super(
            message,
        )

        this.name =
            "AppleIdTokenError"
    }
}

// The internal test app, TT Test, has its own fixed bundle ID (app repo,
// app.config.ts). The test site always accepts it, whatever
// APPLE_IOS_CLIENT_ID holds; live never does.
const TEST_APP_BUNDLE_ID =
    "com.tickettock.app.preview"

function getTestAppClientId() {
    return isStagingDeployment()
        ? TEST_APP_BUNDLE_ID
        : undefined
}

function getAllowedAppleClientIds() {
    const clientIds = [
        process.env
            .APPLE_IOS_CLIENT_ID,

        process.env
            .APPLE_SERVICE_ID,

        getTestAppClientId(),
    ]
        .map(value =>
            value?.trim(),
        )
        .filter(
            (
                value,
            ): value is string =>
                Boolean(value),
        )

    return [
        ...new Set(
            clientIds,
        ),
    ]
}

function appleBoolean(
    value:
        unknown,
) {
    return (
        value ===
        true ||
        value ===
        "true"
    )
}

function isAppleIdTokenPayload(
    payload:
        JWTPayload,
): payload is
    AppleIdTokenPayload {
    return (
        typeof payload.sub ===
        "string" &&
        payload.sub.length >
        0 &&
        (
            payload.email ===
            undefined ||
            (
                typeof payload.email ===
                "string" &&
                payload.email.length >
                0
            )
        ) &&
        (
            payload.email_verified ===
            undefined ||
            typeof payload.email_verified ===
            "boolean" ||
            typeof payload.email_verified ===
            "string"
        ) &&
        (
            payload.is_private_email ===
            undefined ||
            typeof payload.is_private_email ===
            "boolean" ||
            typeof payload.is_private_email ===
            "string"
        )
    )
}

export async function verifyAppleIdToken(
    identityToken:
        string,
): Promise<VerifiedAppleProfile> {
    const allowedClientIds =
        getAllowedAppleClientIds()

    if (
        allowedClientIds.length ===
        0
    ) {
        throw new AppleIdTokenError(
            "apple_auth_not_configured",
        )
    }

    const normalizedToken =
        identityToken.trim()

    if (!normalizedToken) {
        throw new AppleIdTokenError(
            "invalid_apple_token",
        )
    }

    try {
        const {
            payload,
        } =
            await jwtVerify(
                normalizedToken,
                APPLE_JWKS,
                {
                    algorithms: [
                        "RS256",
                    ],

                    issuer:
                        APPLE_ISSUER,

                    audience:
                        allowedClientIds,
                },
            )

        if (
            !isAppleIdTokenPayload(
                payload,
            )
        ) {
            throw new AppleIdTokenError(
                "invalid_apple_token",
                "payload",
            )
        }

        const email =
            payload.email
                ?.trim()
                .toLowerCase() ??
            null

        return {
            sub:
                payload.sub,

            email,

            emailVerified:
                email !==
                null &&
                appleBoolean(
                    payload.email_verified,
                ),

            isPrivateEmail:
                appleBoolean(
                    payload.is_private_email,
                ),
        }
    } catch (error) {
        if (
            error instanceof
            AppleIdTokenError
        ) {
            throw error
        }

        throw new AppleIdTokenError(
            "invalid_apple_token",
            describeAppleTokenFailure(
                error,
                normalizedToken,
            ),
        )
    }
}

// A short, non-secret reason, e.g. "aud; aud=com.example.app" or
// "ERR_JWKS_TIMEOUT; aud=com.example.app".
function describeAppleTokenFailure(
    error:
        unknown,
    token:
        string,
) {
    const failure =
        error &&
        typeof error ===
        "object"
            ? (
                ("claim" in error &&
                    typeof error.claim ===
                    "string" &&
                    error.claim) ||
                ("code" in error &&
                    typeof error.code ===
                    "string" &&
                    error.code) ||
                "unknown"
            )
            : "unknown"

    let audience =
        "unreadable"

    try {
        const {
            aud,
        } =
            decodeJwt(
                token,
            )

        audience =
            Array.isArray(aud)
                ? aud.join(",")
                : aud ??
                "none"
    } catch {
        // Not a JWT at all; the failure above says so.
    }

    return `${failure}; aud=${audience}`.slice(
        0,
        160,
    )
}
