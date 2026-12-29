// app/forgot-password/page.tsx

import type {
  Metadata,
} from "next"
import {
  getTranslations,
} from "next-intl/server"

import {
  ForgotPasswordForm,
} from "@/components/auth/ForgotPasswordForm"
import { AuthFrame } from "@/components/auth/AuthFrame"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "ForgotPasswordPage",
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

export default async function ForgotPasswordPage() {
  const t = await getTranslations("ForgotPasswordPage")

  return (
    <AuthFrame title={t("title")} description={t("description")}>
      <ForgotPasswordForm />
    </AuthFrame>
  )
}
