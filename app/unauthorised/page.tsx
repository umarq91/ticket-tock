// app/unauthorised/page.tsx

import type {
  Metadata,
} from "next"
import Link from "next/link"
import {
  getTranslations,
} from "next-intl/server"

import { auth } from "@/auth"
import { AuthFrame } from "@/components/auth/AuthFrame"
import { DetailsGroup, DetailsRow } from "@/components/ui/Page"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "UnauthorisedPage",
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

export default async function UnauthorisedPage() {
  const [session, t, ui] = await Promise.all([
    auth(),
    getTranslations("UnauthorisedPage"),
    getTranslations("UiShell.unauthorised"),
  ])
  // Signing in is no way forward for someone who already is.
  const signedIn = Boolean(session?.user)

  return (
    <AuthFrame title={t("title")} description={t("description")}>
      <div className="grid gap-3">
        {!signedIn && (
          <Link href="/signin" className="tt-primary w-full">{t("signIn")}</Link>
        )}
        <Link href="/" className={`${signedIn ? "tt-primary" : "tt-secondary"} w-full`}>{t("returnHome")}</Link>
        <Link href="/support" className="inline-flex min-h-11 items-center justify-center text-sm font-semibold text-white/80 hover:text-white">
          {ui("contactSupport")}
        </Link>
      </div>

      <DetailsGroup className="mt-8">
        <DetailsRow title={ui("reasonsTitle")}>
          <ul className="list-disc space-y-2 pl-5 marker:text-lime">
            {(["signedOut", "role", "otherAccount"] as const).map(reason => (
              <li key={reason}>{ui(`reasons.${reason}`)}</li>
            ))}
          </ul>
        </DetailsRow>
      </DetailsGroup>
    </AuthFrame>
  )
}
