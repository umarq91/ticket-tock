import "server-only"

import {
    createRemoteJWKSet,
    jwtVerify,
    type JWTPayload,
} from "jose"
const GOOGLE_ISSUERS:
    string[] = [
        "https://accounts.google.com",
        "accounts.google.com",
    ]

const GOOGLE_JWKS =
    createRemoteJWKSet(
        new URL(
            "https://www.googleapis.com/oauth2/v3/certs",
        ),
    )

interface GoogleIdTokenPayload
    extends JWTPayload {
    sub: string
    email: string
    email_verified: boolean
    name?: string
    picture?: string
}

//

export class GoogleIdTokenError
    extends Error {
    constructor(
        message:
            | "google_auth_not_configured"
            | "invalid_google_token",
    ) {
        super(message)

        this.name =
            "GoogleIdTokenError"
    }
}

function getAllowedGoogleClientIds() {
    const clientIds = [
        process.env.AUTH_GOOGLE_ID,
        process.env
            .GOOGLE_ANDROID_CLIENT_ID,
        process.env
            .GOOGLE_IOS_CLIENT_ID,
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

function isGoogleIdTokenPayload(
    payload:
        JWTPayload,
): payload is
    GoogleIdTokenPayload {
    return (
        typeof payload.sub ===
        "string" &&
        payload.sub.length > 0 &&
        typeof payload.email ===
        "string" &&
        payload.email.length > 0 &&
        payload.email_verified ===
        true &&
        (
            payload.name ===
            undefined ||
            typeof payload.name ===
            "string"
        ) &&
        (
            payload.picture ===
            undefined ||
            typeof payload.picture ===
            "string"
        )
    )
}

export async function verifyGoogleIdToken(
    idToken:
        string,
): Promise<GoogleIdTokenPayload> {
    const allowedClientIds =
        getAllowedGoogleClientIds()

    if (
        allowedClientIds.length ===
        0
    ) {
        throw new GoogleIdTokenError(
            "google_auth_not_configured",
        )
    }

    const normalizedToken =
        idToken.trim()

    if (!normalizedToken) {
        throw new GoogleIdTokenError(
            "invalid_google_token",
        )
    }

    try {
        const {
            payload,
        } =
            await jwtVerify(
                normalizedToken,
                GOOGLE_JWKS,
                {
                    algorithms: [
                        "RS256",
                    ],

                    issuer:
                        GOOGLE_ISSUERS,

                    audience:
                        allowedClientIds,
                },
            )

        if (
            !isGoogleIdTokenPayload(
                payload,
            )
        ) {
            throw new GoogleIdTokenError(
                "invalid_google_token",
            )
        }

        return {
            ...payload,

            sub:
                payload.sub,

            email:
                payload.email
                    .trim()
                    .toLowerCase(),

            email_verified:
                true,

            name:
                payload.name?.trim() ||
                undefined,

            picture:
                payload.picture?.trim() ||
                undefined,
        }
    } catch (error) {
        if (
            error instanceof
            GoogleIdTokenError
        ) {
            throw error
        }

        throw new GoogleIdTokenError(
            "invalid_google_token",
        )
    }
}