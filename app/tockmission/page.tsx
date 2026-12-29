// app/tockmission/page.tsx
//
// TockMission: the signed-in user's referral code, share buttons, referral
// count, earnings (pending / available / paid), history, withdrawals and
// Stripe payout setup. Not found while TOCKMISSION_ENABLED is off.

import { BackToDashboard } from "@/components/dashboard/BackToDashboard"
import { Page } from "@/components/ui/Page"
import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { getLocale, getTranslations } from "next-intl/server"

import { TockMissionDashboard } from "@/components/tockmission/TockMissionDashboard"
import { requireCurrentUser } from "@/lib/auth/requireCurrentUser"
import { TOCKMISSION_ENABLED } from "@/lib/features"
import { getTockMissionSummary } from "@/lib/referrals/tockmissionData"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("TockMission")

  return {
    title: t("metadata.title"),
    description: t("metadata.description"),
    robots: { index: false, follow: false },
  }
}

export default async function TockMissionPage({
  searchParams,
}: {
  searchParams: Promise<{ connect?: string }>
}) {
  if (!TOCKMISSION_ENABLED) {
    notFound()
  }

  const [user, locale, params] = await Promise.all([
    requireCurrentUser(),
    getLocale(),
    searchParams,
  ])

  const summary = await getTockMissionSummary(user.id, locale)

  return (
    <Page>
        <BackToDashboard />
        <TockMissionDashboard
          summary={summary}
          locale={locale}
          connectState={params.connect ?? null}
        />
    </Page>
  )
}
