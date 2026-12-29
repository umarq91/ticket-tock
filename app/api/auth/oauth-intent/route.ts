// app/api/auth/oauth-intent/route.ts

import {
  NextResponse,
} from "next/server"
import {
  z,
} from "zod"

import { PRIMARY_TICKETING_ENABLED, TOCKMISSION_ENABLED } from "@/lib/features"
import { REFERRAL_COOKIE_NAME } from "@/lib/referrals/config"
import { normalizeReferralCode } from "@/lib/referrals/referralCodes"
import {
  referralCookieOptions,
  serializeReferralCookie,
} from "@/lib/referrals/referralCookie"

export const runtime =
  "nodejs"

const oauthIntentSchema =
  z.object({
    role: z.enum([
      "customer",
      "promoter",
    ]),

    acceptedTerms:
      z.literal(true),

    acceptedPromoterTerms:
      z.boolean(),

    locale: z.enum([
      "en",
      "es",
      "pt-BR",
    ]),

    // TockMission: code typed into the sign-up form before Google/Apple.
    referralCode:
      z
        .string()
        .trim()
        .max(32)
        .optional(),
  }).superRefine(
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
            "Producer terms must be accepted",
        })
      }
    },
  )

export async function POST(
  request: Request,
) {
  try {
    const body:
      unknown =
      await request.json()

    const result =
      oauthIntentSchema.safeParse(
        body,
      )

    if (!result.success || (!PRIMARY_TICKETING_ENABLED && result.data.role === "promoter")) {
      return NextResponse.json(
        {
          success: false,
          code:
            "invalid_oauth_intent",
        },
        {
          status: 400,
        },
      )
    }

    const intent = {
      role:
        result.data.role,

      acceptedTerms: true,

      acceptedPromoterTerms:
        result.data.role ===
          "promoter"
          ? result.data
            .acceptedPromoterTerms
          : false,

      locale:
        result.data.locale,

      createdAt:
        Date.now(),
    }

    const encodedIntent =
      Buffer.from(
        JSON.stringify(
          intent,
        ),
        "utf8",
      ).toString(
        "base64url",
      )

    const response =
      NextResponse.json({
        success: true,
      })

    response.cookies.set(
      "tickettock_oauth_intent",
      encodedIntent,
      {
        httpOnly: true,
        secure: true,
        sameSite: "none",
        path: "/",
        maxAge:
          10 * 60,
      },
    )

    // TockMission: remember a typed referral code for account creation
    // (auth.ts reads it from the same cookie /r/<CODE> uses).
    const referralCode =
      TOCKMISSION_ENABLED
        ? normalizeReferralCode(
          result.data.referralCode,
        )
        : null

    if (referralCode) {
      response.cookies.set(
        REFERRAL_COOKIE_NAME,
        serializeReferralCookie(
          referralCode,
          "signup_field",
        ),
        referralCookieOptions,
      )
    }

    return response
  } catch {
    return NextResponse.json(
      {
        success: false,
        code:
          "invalid_oauth_intent",
      },
      {
        status: 400,
      },
    )
  }
}