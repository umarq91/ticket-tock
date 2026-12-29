// app/r/[code]/route.ts
//
// TockMission share link: https://tickettock.app/r/<CODE>. Remembers the
// code for 30 days (cookie) and sends the visitor to sign-up with the code
// filled in. With TockMission off it just goes to sign-up.

import { NextResponse } from "next/server"

import { TOCKMISSION_ENABLED } from "@/lib/features"
import { REFERRAL_COOKIE_NAME } from "@/lib/referrals/config"
import { normalizeReferralCode } from "@/lib/referrals/referralCodes"
import {
  referralCookieOptions,
  serializeReferralCookie,
} from "@/lib/referrals/referralCookie"

export const runtime = "nodejs"

interface RouteProps {
  params: Promise<{
    code: string
  }>
}

export async function GET(request: Request, { params }: RouteProps) {
  const signupUrl = new URL("/signup", request.url)

  if (!TOCKMISSION_ENABLED) {
    return NextResponse.redirect(signupUrl)
  }

  const { code: rawCode } = await params
  const code = normalizeReferralCode(decodeURIComponent(rawCode))

  if (!code) {
    return NextResponse.redirect(signupUrl)
  }

  signupUrl.searchParams.set("ref", code)

  const response = NextResponse.redirect(signupUrl)

  response.cookies.set(
    REFERRAL_COOKIE_NAME,
    serializeReferralCookie(code, "link"),
    referralCookieOptions,
  )

  return response
}
