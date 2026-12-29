// app/dashboard/team/page.tsx
//
// The promoter's team (Cantina build list item 6): invite people with
// their own logins, choose what each may do, see who did what. Owners and
// members with "team.manage".

import type {
  Metadata,
} from "next"
import {
  redirect,
} from "next/navigation"
import {
  getTranslations,
} from "next-intl/server"

import {
  TeamManager,
} from "@/components/team/TeamManager"
import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
  getWebActingPromoter,
} from "@/lib/team/context"
import {
  getTeamOverview,
} from "@/lib/team/manage"
import {
  TEAM_PERMISSIONS,
  can,
} from "@/lib/team/permissions"

import { Handoff } from "@/components/motion"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "TeamPage",
    )

  return {
    title:
      t("metadata.title"),
    robots: {
      index: false,
      follow: false,
    },
  }
}

export default async function TeamPage() {
  const user =
    await requireCurrentUser()

  const acting =
    await getWebActingPromoter(
      user.id,
    )

  if (
    !acting ||
    !can(
      acting.access,
      "team.manage",
    )
  ) {
    redirect("/dashboard")
  }

  const [
    overview,
    t,
  ] = await Promise.all([
    getTeamOverview(
      acting.access,
    ),
    getTranslations("TeamPage"),
  ])

  const grantable =
    acting.access.isOwner ||
    acting.access.isAdmin
      ? [
        ...TEAM_PERMISSIONS,
      ]
      : acting.access.permissions

  return (
    <main className="min-h-[calc(100vh-4rem)] tt-stage">
      <Handoff className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-lime">
          {t("eyebrow")}
        </p>

        <h1 className="tt-display mt-3 text-4xl tracking-[-0.04em] text-white">
          {overview.name || t("title")}
        </h1>

        <p className="mt-3 max-w-2xl text-sm leading-6 text-white/80">
          {t("description")}
        </p>

        <div className="mt-8">
          <TeamManager
            initialName={overview.name}
            members={overview.members}
            activity={overview.activity}
            grantable={grantable}
          />
        </div>
      </Handoff>
    </main>
  )
}
