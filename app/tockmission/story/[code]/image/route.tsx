// app/tockmission/story/[code]/image/route.tsx — the 1080×1920 Stories
// picture for a TockMission code. ?lang=en|es-MX|pt-BR, else the visitor's
// language.

import { getLocale } from "next-intl/server"

import { currentLocale, isSupportedLocale } from "@/i18n/config"
import { TOCKMISSION_ENABLED } from "@/lib/features"
import { normalizeReferralCode } from "@/lib/referrals/referralCodes"
import { referralCodeExists, renderStoryImage } from "@/lib/tockmission/storyImage"

export const runtime = "nodejs"

export async function GET(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const code = normalizeReferralCode(decodeURIComponent((await params).code))

  if (!TOCKMISSION_ENABLED || !code || !(await referralCodeExists(code))) {
    return new Response("Not found", { status: 404 })
  }

  const lang = currentLocale(new URL(request.url).searchParams.get("lang"))
  const fallback = await getLocale()
  const locale = isSupportedLocale(lang)
    ? lang
    : isSupportedLocale(fallback)
      ? fallback
      : "es-MX"

  return renderStoryImage(code, locale)
}
