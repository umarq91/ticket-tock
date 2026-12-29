"use client"

// Choose which team (promoter account) to act for, when someone belongs
// to more than one (Cantina build list item 6).

import {
  useRouter,
} from "next/navigation"
import {
  useState,
} from "react"
import {
  useTranslations,
} from "next-intl"

import { TabPill } from "@/components/motion"

export function TeamSwitcher({
  teams,
  currentPromoterId,
}: {
  teams: {
    promoterId: string
    name: string
    isOwner: boolean
  }[]
  // "personal" when acting as oneself.
  currentPromoterId: string
}) {
  const t =
    useTranslations("TeamPage.switcher")

  const router =
    useRouter()

  const [busy, setBusy] =
    useState(false)

  // People who aren't promoters themselves (customers, admins) can go
  // back to their own view.
  const hasOwn =
    teams.some(
      (team) => team.isOwner,
    )

  const choices = [
    ...teams,
    ...(hasOwn
      ? []
      : [
        {
          promoterId: "personal",
          name: "",
          isOwner: true,
        },
      ]),
  ]

  if (choices.length < 2) {
    return null
  }

  async function select(
    promoterId: string,
  ) {
    if (promoterId === currentPromoterId) {
      return
    }

    setBusy(true)

    try {
      await fetch(
        "/api/team/select",
        {
          method: "POST",
          headers: {
            "Content-Type":
              "application/json",
          },
          body: JSON.stringify({
            promoterId,
          }),
        },
      )

      router.refresh()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 pt-6 sm:px-6 lg:px-8">
      <span aria-hidden className="text-xs font-black uppercase tracking-wide text-white/70">
        {t("label")}
      </span>

      <TabPill
        size="sm"
        label={t("label")}
        value={currentPromoterId}
        className={busy ? "pointer-events-none opacity-60" : ""}
        onChange={(promoterId) => {
          if (!busy) {
            void select(promoterId)
          }
        }}
        items={choices.map((team) => ({
          value: team.promoterId,
          label: team.isOwner
            ? `${t("own")}${team.name ? ` · ${team.name}` : ""}`
            : team.name,
        }))}
      />
    </div>
  )
}
