// app/tockmission/story/[code]/page.tsx
//
// "Post to Stories": the person's 9:16 TockMission picture with a Share button
// (the phone's share sheet, with Instagram Stories among the options), a
// download, and the link to add as a link sticker. Public, so it also works
// when opened from the app.

import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getLocale, getTranslations } from "next-intl/server"

import { TockMissionStoryActions } from "@/components/tockmission/TockMissionStoryActions"
import { Handoff, VelocityTilt } from "@/components/motion"
import { TOCKMISSION_ENABLED } from "@/lib/features"
import { buildReferralLink, normalizeReferralCode } from "@/lib/referrals/referralCodes"
import { referralCodeExists, STORY_VERSION } from "@/lib/tockmission/storyImage"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("TockMissionPromo")
  return {
    title: t("story.pageTitle"),
    robots: { index: false, follow: false },
  }
}

export default async function TockMissionStoryPage({
  params,
}: {
  params: Promise<{ code: string }>
}) {
  const code = normalizeReferralCode(decodeURIComponent((await params).code))

  if (!TOCKMISSION_ENABLED || !code || !(await referralCodeExists(code))) {
    notFound()
  }

  const [t, locale] = await Promise.all([
    getTranslations("TockMissionPromo"),
    getLocale(),
  ])

  const imageUrl = `/tockmission/story/${encodeURIComponent(code)}/image?lang=${encodeURIComponent(locale)}&v=${STORY_VERSION}`
  const link = buildReferralLink(process.env.NEXT_PUBLIC_APP_URL || "https://tickettock.app", code)

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-[#060709] px-4 py-8 text-[#F2F2F5]">
      <div className="mx-auto flex max-w-[420px] flex-col items-center">
        <p className="text-xs font-extrabold tracking-[0.12em] text-[#FFB547]">TOCKMISSION</p>
        <h1 className="mt-1 text-center text-2xl font-black">{t("story.pageTitle")}</h1>

        <Handoff className="mt-5 w-full max-w-[340px]">
          <VelocityTilt className="rounded-[22px]">
            {/* eslint-disable-next-line @next/next/no-img-element -- generated picture, already 1080×1920 */}
            <img
              src={imageUrl}
              alt={t("story.alt", { code })}
              width={1080}
              height={1920}
              className="aspect-[9/16] w-full rounded-[22px] border border-[#FFB547]/40 shadow-[0_0_40px_rgba(255,181,71,0.25)]"
            />
          </VelocityTilt>
        </Handoff>

        <TockMissionStoryActions imageUrl={imageUrl} code={code} link={link} />

        <p className="mt-4 text-center text-[11px] leading-4 text-[#9597A5]">{t("finePrint")}</p>
      </div>
    </main>
  )
}
