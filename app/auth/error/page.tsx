// app/auth/error/page.tsx

import type {
  Metadata,
} from "next"
import Link from "next/link"
import {
  getTranslations,
} from "next-intl/server"

import { AuthFrame } from "@/components/auth/AuthFrame"

interface AuthErrorPageProps {
  searchParams: Promise<{
    error?: string
  }>
}

type AuthErrorMessageKey =
  | "configuration"
  | "accessDenied"
  | "verification"
  | "invalidCredentials"
  | "accountNotLinked"
  | "sessionRequired"
  | "default"

const errorMessageKeys: Record<
  string,
  AuthErrorMessageKey
> = {
  Configuration:
    "configuration",

  AccessDenied:
    "accessDenied",

  Verification:
    "verification",

  CredentialsSignin:
    "invalidCredentials",

  CallbackRouteError:
    "invalidCredentials",

  OAuthAccountNotLinked:
    "accountNotLinked",

  SessionRequired:
    "sessionRequired",
}

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "AuthError",
    )

  return {
    title:
      t("metadataTitle"),

    description:
      t(
        "metadataDescription",
      ),

    robots: {
      index: false,
      follow: false,
    },
  }
}

export default async function AuthErrorPage({
  searchParams,
}: AuthErrorPageProps) {
  const [
    params,
    t,
    ui,
  ] = await Promise.all([
    searchParams,

    getTranslations(
      "AuthError",
    ),

    getTranslations(
      "UiShell.authError",
    ),
  ])

  const knownCode =
    params.error && params.error in errorMessageKeys
      ? params.error
      : null

  const messageKey =
    errorMessageKeys[
      params.error ?? ""
    ] ?? "default"

  return (
    <AuthFrame title={t("title")}>
      <p role="alert" className="text-base leading-6 text-white">{t(`messages.${messageKey}`)}</p>
      <p className="mt-2 text-base leading-6 text-muted">{ui(`hints.${messageKey}`)}</p>

      <div className="mt-6 grid gap-3">
        <Link href="/signin" className="tt-primary w-full">{t("returnToSignIn")}</Link>
        {messageKey === "invalidCredentials" && (
          <Link href="/forgot-password" className="tt-secondary w-full">{ui("forgotPassword")}</Link>
        )}
        {/* Support pages need a session, so help is by email here. */}
        <a href="mailto:support@tickettock.app" className="tt-secondary w-full">{t("getHelp")}</a>
      </div>

      {knownCode && (
        <p className="tt-mono mt-6 text-xs text-muted">{ui("code", { code: knownCode })}</p>
      )}
    </AuthFrame>
  )
}
