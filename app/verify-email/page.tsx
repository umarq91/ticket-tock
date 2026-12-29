// app/verify-email/page.tsx

import type {
  Metadata,
} from "next"
import Link from "next/link"
import {
  getTranslations,
} from "next-intl/server"

import {
  VerifyEmailForm,
} from "@/components/auth/VerifyEmailForm"
import { AuthFrame } from "@/components/auth/AuthFrame"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "VerifyEmailPage",
    )

  return {
    title: t("metadata.title"),
    description:
      t("metadata.description"),
    robots: {
      index: false,
      follow: false,
    },
  }
}

interface VerifyEmailPageProps {
  searchParams: Promise<{
    token?: string
  }>
}

export default async function VerifyEmailPage({
  searchParams,
}: VerifyEmailPageProps) {
  const [
    { token },
    t,
  ] = await Promise.all([
    searchParams,
    getTranslations(
      "VerifyEmailPage",
    ),
  ])

  if (token) return <VerifyEmailForm token={token} />

  return (
    <AuthFrame title={t("invalid.title")}>
      <p role="alert" className="text-base leading-6 text-muted">{t("invalid.description")}</p>
      <Link href="/account" className="tt-primary mt-6 w-full">
        {t("invalid.accountSettings")}
      </Link>
    </AuthFrame>
  )
}
