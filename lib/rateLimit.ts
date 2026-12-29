// lib/rateLimit.ts

import "server-only"

import {
    createHmac,
} from "crypto"

import {
    Ratelimit,
} from "@upstash/ratelimit"

import {
    redis,
} from "@/lib/redis"

type RateLimitResult =
  Awaited<
    ReturnType<
      Ratelimit["limit"]
    >
  >

const ephemeralCache =
    new Map<string, number>()

export const rateLimits = {
    signInIp: new Ratelimit({
        redis,
        limiter:
            Ratelimit.slidingWindow(
                10,
                "15 m",
            ),
        prefix:
            "tickettock:signin:ip",
        ephemeralCache,
        analytics: false,
    }),

    signInEmail: new Ratelimit({
        redis,
        limiter:
            Ratelimit.slidingWindow(
                10,
                "15 m",
            ),
        prefix:
            "tickettock:signin:email",
        ephemeralCache,
        analytics: false,
    }),

    registration: new Ratelimit({
        redis,
        limiter:
            Ratelimit.slidingWindow(
                5,
                "1 h",
            ),
        prefix:
            "tickettock:register",
        ephemeralCache,
        analytics: false,
    }),

    forgotPasswordIp:
        new Ratelimit({
            redis,
            limiter:
                Ratelimit.slidingWindow(
                    5,
                    "15 m",
                ),
            prefix:
                "tickettock:forgot:ip",
            ephemeralCache,
            analytics: false,
        }),

    forgotPasswordEmail:
        new Ratelimit({
            redis,
            limiter:
                Ratelimit.slidingWindow(
                    5,
                    "15 m",
                ),
            prefix:
                "tickettock:forgot:email",
            ephemeralCache,
            analytics: false,
        }),

    resetPassword:
        new Ratelimit({
            redis,
            limiter:
                Ratelimit.slidingWindow(
                    10,
                    "15 m",
                ),
            prefix:
                "tickettock:reset",
            ephemeralCache,
            analytics: false,
        }),

    promoterLead:
        new Ratelimit({
            redis,
            limiter:
                Ratelimit.slidingWindow(
                    5,
                    "1 h",
                ),
            prefix:
                "tickettock:promoter-lead",
            ephemeralCache,
            analytics: false,
        }),

    verification:
        new Ratelimit({
            redis,
            limiter:
                Ratelimit.slidingWindow(
                    3,
                    "15 m",
                ),
            prefix:
                "tickettock:verification",
            ephemeralCache,
            analytics: false,
        }),
}

export function createRateLimitIdentifier(
    scope: string,
    value: string,
) {
    const secret =
        process.env.AUTH_SECRET

    if (!secret) {
        throw new Error(
            "AUTH_SECRET is not configured",
        )
    }

    return createHmac(
        "sha256",
        secret,
    )
        .update(
            `${scope}:${value
                .trim()
                .toLowerCase()}`,
        )
        .digest("hex")
}

export function getRateLimitHeaders(
    result: RateLimitResult,
) {
    const retryAfter =
        Math.max(
            0,
            Math.ceil(
                (
                    result.reset -
                    Date.now()
                ) / 1000,
            ),
        )

    return {
        "X-RateLimit-Limit":
            String(result.limit),

        "X-RateLimit-Remaining":
            String(
                Math.max(
                    0,
                    result.remaining,
                ),
            ),

        "X-RateLimit-Reset":
            String(result.reset),

        "Retry-After":
            String(retryAfter),
    }
}