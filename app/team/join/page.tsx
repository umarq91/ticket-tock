// app/team/join/page.tsx
//
// Where an invite link lands (Cantina build list item 6). Signed in with
// the invited email: a Join button. Otherwise: sign in or create an
// account with that email; the dashboard then shows the invite too.

import type {
  Metadata,
} from "next"
import Link from "next/link"
import { Link2 as LinkIcon } from "lucide-react"
import {
  getTranslations,
} from "next-intl/server"

import {
  auth,
} from "@/auth"
import {
  JoinTeamButton,
} from "@/components/team/JoinTeamButton"
import {
  SwitchAccountButton,
} from "@/components/team/SwitchAccountButton"
import {
  findInvite,
} from "@/lib/team/manage"
import { Handoff } from "@/components/motion"

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
}

export default async function JoinTeamPage({
  searchParams,
}: {
  searchParams: Promise<{
    token?: string | string[]
  }>
}) {
  const params =
    await searchParams

  const token =
    typeof params.token === "string"
      ? params.token
      : ""

  const [
    session,
    invite,
    t,
  ] = await Promise.all([
    auth(),
    findInvite(token),
    getTranslations("TeamPage"),
  ])
  const ui = await getTranslations("UiAccount.team")

  const roleName =
    invite
      ? t(`roles.${invite.role}.name`)
      : ""

  // Sign in comes back here afterwards.
  const joinPath =
    `/team/join?token=${encodeURIComponent(token)}`

  const signInHref =
    `/signin?callbackUrl=${encodeURIComponent(joinPath)}`

  const signedInEmail =
    session?.user?.email
      ?.toLowerCase() ??
    null

  return (
    <main className="min-h-[calc(100vh-4rem)] tt-stage">
      <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
        <Handoff className="tt-card p-6 sm:p-8">
          {!invite ? (
            <div className="flex gap-3">
              <LinkIcon aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
              <p className="text-base font-semibold text-white">
                {t("join.invalid")}
              </p>
            </div>
          ) : (
            <>
              <p className="tt-eyebrow">{ui("eyebrow")}</p>
              <h1 className="tt-display mt-3 text-4xl leading-tight text-white sm:text-5xl">
                {t("join.title", {
                  team: invite.teamName,
                })}
              </h1>

              <p className="mt-3 text-base leading-7 text-white/85">
                {t("join.description", {
                  role: roleName,
                })}
              </p>
              {t.has(`roles.${invite.role}.description`) && (
                <div className="mt-5 rounded-[10px] border border-line p-4">
                  <span className="tt-chip" data-tone="lime">{roleName}</span>
                  <p className="mt-2 text-sm leading-6 text-muted">
                    {t(`roles.${invite.role}.description`)}
                  </p>
                </div>
              )}

              <div className="mt-6">
                {signedInEmail ===
                  invite.email ? (
                  <>
                    <p className="mb-4 text-xs text-white/70">
                      {t("join.signedInAs", {
                        email: invite.email,
                      })}
                    </p>

                    <JoinTeamButton
                      token={token}
                    />
                  </>
                ) : signedInEmail ? (
                  <>
                    <p className="text-base font-semibold leading-7 text-warning">
                      {t("join.mismatch", {
                        email: invite.email,
                      })}
                    </p>

                    <p className="mt-2 text-sm text-white/80">
                      {t("join.signedInOther", {
                        email: signedInEmail,
                      })}
                    </p>

                    <div className="mt-5">
                      <SwitchAccountButton
                        joinPath={joinPath}
                        label={t("join.switchAccount", {
                          email: invite.email,
                        })}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-sm leading-6 text-white/80">
                      {t("join.signInHint", {
                        email: invite.email,
                      })}
                    </p>

                    <div className="mt-5 flex flex-wrap gap-3">
                      <Link
                        href={signInHref}
                        className="tt-primary"
                      >
                        {t("join.signIn")}
                      </Link>

                      <Link
                        href="/signup"
                        className="tt-secondary"
                      >
                        {t("join.signUp")}
                      </Link>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </Handoff>
      </div>
    </main>
  )
}
