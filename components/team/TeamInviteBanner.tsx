"use client"

// "You're invited to join California Cantina" on the dashboard (Cantina
// build list item 6), for invites sent to this person's email.

import {
  LoaderCircle,
  Users,
} from "lucide-react"
import {
  useRouter,
} from "next/navigation"
import {
  useState,
} from "react"
import {
  useTranslations,
} from "next-intl"

export function TeamInviteBanner({
  invites,
}: {
  invites: {
    memberId: string
    teamName: string
    role: string
  }[]
}) {
  const t =
    useTranslations("TeamPage")

  const router =
    useRouter()

  const [busy, setBusy] =
    useState<string | null>(null)

  const [error, setError] =
    useState<string | null>(null)

  if (invites.length === 0) {
    return null
  }

  async function join(
    memberId: string,
  ) {
    setBusy(memberId)
    setError(null)

    try {
      const response =
        await fetch(
          "/api/team/accept",
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body: JSON.stringify({
              memberId,
            }),
          },
        )

      const data =
        (await response.json()) as {
          ok: boolean
          error?: {
            code?: string
          }
        }

      if (!data.ok) {
        const code =
          data.error?.code

        setError(
          code &&
            t.has(`errors.${code}`)
            ? t(`errors.${code}`)
            : t("errors.generic"),
        )
        return
      }

      router.refresh()
    } catch {
      setError(t("errors.generic"))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-3 px-4 pt-6 sm:px-6 lg:px-8">
      {invites.map((invite) => (
        <div
          key={invite.memberId}
          className="tt-card tt-handoff flex flex-col gap-4 border-lime/50 p-5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-lime text-black">
              <Users className="h-5 w-5" />
            </span>

            <div>
              <p className="text-base font-black text-white">
                {t("banner.title", {
                  team: invite.teamName,
                })}
              </p>

              <p className="mt-1 text-sm text-white/75">
                {t("banner.description", {
                  role:
                    t.has(`roles.${invite.role}.name`)
                      ? t(`roles.${invite.role}.name`)
                      : invite.role,
                })}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              void join(invite.memberId)
            }
            className="tt-primary shrink-0 disabled:opacity-50"
          >
            {busy === invite.memberId && (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            )}
            {t("banner.join")}
          </button>
        </div>
      ))}

      {error && (
        <p
          role="alert"
          className="text-sm font-semibold text-red-200"
        >
          {error}
        </p>
      )}
    </div>
  )
}
