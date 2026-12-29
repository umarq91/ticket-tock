// lib/mobile-auth/tokens.ts

import "server-only"

import {
  createHash,
  randomBytes,
  randomUUID,
} from "crypto"

import {
  SignJWT,
  jwtVerify,
} from "jose"

import type {
  AccountStatus,
  PromoterStatus,
  UserRole,
} from "@/models/User"

const ACCESS_TOKEN_LIFETIME_SECONDS =
  15 * 60

const REFRESH_TOKEN_LIFETIME_SECONDS =
  30 *
  24 *
  60 *
  60

const MOBILE_TOKEN_ISSUER =
  "tickettock"

const MOBILE_TOKEN_AUDIENCE =
  "tickettock-mobile"

export interface MobileAccessTokenUser {
  id:
    string

  role:
    UserRole

  accountStatus:
    AccountStatus

  promoterStatus:
    PromoterStatus

  sessionVersion:
    number
}

export interface VerifiedMobileAccessToken
  extends MobileAccessTokenUser {
  issuedAt:
    number

  expiresAt:
    number
}

function getMobileAuthSecret() {
  const secret =
    process.env
      .MOBILE_AUTH_SECRET

  if (!secret) {
    throw new Error(
      "MOBILE_AUTH_SECRET is not configured.",
    )
  }

  if (
    secret.length <
    32
  ) {
    throw new Error(
      "MOBILE_AUTH_SECRET must contain at least 32 characters.",
    )
  }

  return new TextEncoder().encode(
    secret,
  )
}

export async function createMobileAccessToken(
  user:
    MobileAccessTokenUser,
) {
  const issuedAt =
    Math.floor(
      Date.now() /
        1000,
    )

  const expiresAt =
    issuedAt +
    ACCESS_TOKEN_LIFETIME_SECONDS

  const token =
    await new SignJWT({
      role:
        user.role,

      accountStatus:
        user.accountStatus,

      promoterStatus:
        user.promoterStatus,

      sessionVersion:
        user.sessionVersion,

      tokenType:
        "access",
    })
      .setProtectedHeader({
        alg:
          "HS256",

        typ:
          "JWT",
      })
      .setSubject(
        user.id,
      )
      .setIssuer(
        MOBILE_TOKEN_ISSUER,
      )
      .setAudience(
        MOBILE_TOKEN_AUDIENCE,
      )
      .setIssuedAt(
        issuedAt,
      )
      .setExpirationTime(
        expiresAt,
      )
      .sign(
        getMobileAuthSecret(),
      )

  return {
    token,

    expiresAt,

    expiresIn:
      ACCESS_TOKEN_LIFETIME_SECONDS,
  }
}

export async function verifyMobileAccessToken(
  token: string,
): Promise<VerifiedMobileAccessToken> {
  const {
    payload,
  } =
    await jwtVerify(
      token,

      getMobileAuthSecret(),

      {
        issuer:
          MOBILE_TOKEN_ISSUER,

        audience:
          MOBILE_TOKEN_AUDIENCE,

        algorithms: [
          "HS256",
        ],
      },
    )

  if (
    payload.tokenType !==
      "access" ||
    typeof payload.sub !==
      "string" ||
    typeof payload.role !==
      "string" ||
    typeof payload.accountStatus !==
      "string" ||
    typeof payload.promoterStatus !==
      "string" ||
    typeof payload.sessionVersion !==
      "number" ||
    typeof payload.iat !==
      "number" ||
    typeof payload.exp !==
      "number"
  ) {
    throw new Error(
      "invalid_mobile_access_token",
    )
  }

  return {
    id:
      payload.sub,

    role:
      payload.role as
      UserRole,

    accountStatus:
      payload.accountStatus as
      AccountStatus,

    promoterStatus:
      payload.promoterStatus as
      PromoterStatus,

    sessionVersion:
      payload.sessionVersion,

    issuedAt:
      payload.iat,

    expiresAt:
      payload.exp,
  }
}

export function createRefreshToken() {
  return randomBytes(
    48,
  ).toString(
    "base64url",
  )
}

export function hashRefreshToken(
  token: string,
) {
  return createHash(
    "sha256",
  )
    .update(
      token,
    )
    .digest(
      "hex",
    )
}

export function createRefreshTokenFamilyId() {
  return randomUUID()
}

export function getRefreshTokenExpiryDate() {
  return new Date(
    Date.now() +
      REFRESH_TOKEN_LIFETIME_SECONDS *
        1000,
  )
}

export function getRefreshTokenLifetimeSeconds() {
  return REFRESH_TOKEN_LIFETIME_SECONDS
}