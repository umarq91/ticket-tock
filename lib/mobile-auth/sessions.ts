// lib/mobile-auth/sessions.ts

import "server-only"

import {
    dbConnect,
} from "@/lib/dbConnect"

import MobileRefreshToken from "@/models/MobileRefreshToken"

import {
    createMobileAccessToken,
    createRefreshToken,
    createRefreshTokenFamilyId,
    getRefreshTokenExpiryDate,
    hashRefreshToken,
    type MobileAccessTokenUser,
} from "./tokens"

interface IssueMobileSessionInput {
    user:
    MobileAccessTokenUser

    familyId?:
    string

    userAgent?:
    | string
    | null
}

function normalizeUserAgent(
    value:
        | string
        | null
        | undefined,
) {
    if (!value) {
        return null
    }

    return value
        .trim()
        .slice(
            0,

            500,
        )
}

export async function issueMobileSession({
    user,

    familyId,

    userAgent,
}: IssueMobileSessionInput) {
    await dbConnect()

    const refreshToken =
        createRefreshToken()

    const refreshTokenHash =
        hashRefreshToken(
            refreshToken,
        )

    const tokenFamilyId =
        familyId ??
        createRefreshTokenFamilyId()

    const refreshTokenExpiresAt =
        getRefreshTokenExpiryDate()

    const accessToken =
        await createMobileAccessToken(
            user,
        )

    await MobileRefreshToken.create({
        userId:
            user.id,

        sessionVersion:
            user.sessionVersion,

        tokenHash:
            refreshTokenHash,

        familyId:
            tokenFamilyId,

        expiresAt:
            refreshTokenExpiresAt,

        revokedAt:
            null,

        replacedByTokenHash:
            null,

        lastUsedAt:
            null,

        userAgent:
            normalizeUserAgent(
                userAgent,
            ),
    })

    return {
        tokenType:
            "Bearer" as const,

        accessToken:
            accessToken.token,

        accessTokenExpiresAt:
            accessToken.expiresAt,

        accessTokenExpiresIn:
            accessToken.expiresIn,

        refreshToken,

        refreshTokenExpiresAt:
            refreshTokenExpiresAt.toISOString(),
    }
}

export async function revokeMobileTokenFamily(
    familyId: string,
) {
    await dbConnect()

    const revokedAt =
        new Date()

    await MobileRefreshToken.updateMany(
        {
            familyId,

            revokedAt:
                null,
        },

        {
            $set: {
                revokedAt,
            },
        },
    )
}

export async function revokeAllMobileSessionsForUser(
    userId: string,
) {
    await dbConnect()

    const revokedAt =
        new Date()

    await MobileRefreshToken.updateMany(
        {
            userId,

            revokedAt:
                null,
        },

        {
            $set: {
                revokedAt,
            },
        },
    )
}