import { safeCallbackUrl } from "@/lib/auth/safeCallbackUrl"
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import {
  getTranslations,
} from "next-intl/server"

import { auth } from "@/auth"
import { AuthLayout } from "@/components/auth/AuthLayout"
import { SignUpForm } from "@/components/auth/SignUpForm"
import { PRIMARY_TICKETING_ENABLED, TOCKMISSION_ENABLED } from "@/lib/features"
import { normalizeReferralCode } from "@/lib/referrals/referralCodes"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("SignUpPage")

  return {
    title: t("metadata.title"),
    description: t("metadata.description"),
    robots: {
      index: false,
      follow: false,
    },
  }
}

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ role?: string | string[]; ref?: string | string[]; callbackUrl?: string | string[] }> }) {
  const params = await searchParams
  // TockMission: /r/<CODE> sends people here with ?ref=<CODE>.
  const initialReferralCode = PRIMARY_TICKETING_ENABLED && TOCKMISSION_ENABLED
    ? normalizeReferralCode(Array.isArray(params.ref) ? params.ref[0] : params.ref) ?? ""
    : ""
  const initialRole = PRIMARY_TICKETING_ENABLED && params.role === "promoter" ? "promoter" : "customer"
  // Where to go after signing up, e.g. back to the tickets someone was buying
  // (only this site's own paths; anything else is the dashboard).
  const checkedCallback = safeCallbackUrl(params.callbackUrl)
  const callbackUrl = !PRIMARY_TICKETING_ENABLED && checkedCallback === "/dashboard" ? "/" : checkedCallback
  const [session, t] = await Promise.all([
    auth(),
    getTranslations("SignUpPage"),
  ])

  if (session?.user) {
    redirect(callbackUrl)
  }

  return (
    <AuthLayout title={t("title")} promoter={initialRole === "promoter"}>
      <SignUpForm
        initialRole={initialRole}
        initialReferralCode={initialReferralCode}
        callbackUrl={callbackUrl}
      />
    </AuthLayout>
  )
}
