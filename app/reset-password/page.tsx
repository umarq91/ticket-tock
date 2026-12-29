// app/reset-password/page.tsx

import type {
  Metadata,
} from "next"
import Link from "next/link"
import {
  getTranslations,
} from "next-intl/server"

import {
  ResetPasswordForm,
} from "@/components/auth/ResetPasswordForm"
import { AuthFrame } from "@/components/auth/AuthFrame"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "ResetPasswordPage",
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

interface ResetPasswordPageProps {
  searchParams: Promise<{
    token?: string
  }>
}

export default async function ResetPasswordPage({
  searchParams,
}: ResetPasswordPageProps) {
  const [
    { token },
    t,
  ] = await Promise.all([
    searchParams,
    getTranslations(
      "ResetPasswordPage",
    ),
  ])

  if (!token) {
    return (
      <AuthFrame title={t("title")}>
        <p role="alert" className="text-base leading-6 text-danger">{t("invalidToken")}</p>
        <Link href="/forgot-password" className="tt-primary mt-6 w-full">
          {t("requestAnotherLink")}
        </Link>
      </AuthFrame>
    )
  }

  return (
    <AuthFrame title={t("title")} description={t("description")}>
      <ResetPasswordForm token={token} />
    </AuthFrame>
  )
}
