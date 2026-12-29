import type { Metadata } from "next"
import { redirect } from "next/navigation"
import {
  getTranslations,
} from "next-intl/server"

import { PRIMARY_TICKETING_ENABLED } from "@/lib/features"
import { auth } from "@/auth"
import { SignInForm } from "@/components/auth/SignInForm"
import { safeCallbackUrl } from "@/lib/auth/safeCallbackUrl"
import { AuthLayout } from "@/components/auth/AuthLayout"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("SignInPage")

  return {
    title: t("metadata.title"),
    description: t("metadata.description"),
    robots: {
      index: false,
      follow: false,
    },
  }
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string | string[] }>
}) {
  const [session, t, query] = await Promise.all([
    auth(),
    getTranslations("SignInPage"),
    searchParams,
  ])

  // Back to where they were (e.g. an event's tickets mid-checkout).
  const checkedCallback = safeCallbackUrl(query.callbackUrl)
  const callbackUrl = !PRIMARY_TICKETING_ENABLED && checkedCallback === "/dashboard" ? "/" : checkedCallback

  if (session?.user) {
    redirect(callbackUrl)
  }

  return (
    <AuthLayout title={t("metadata.title")}>
      <SignInForm callbackUrl={callbackUrl} />
    </AuthLayout>
  )
}
