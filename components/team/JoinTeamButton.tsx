"use client"

import {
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

import { Magnetic, ProgressButton } from "@/components/motion"

// Accepts an invite from its link (Cantina build list item 6).
export function JoinTeamButton({
  token,
}: {
  token: string
}) {
  const t =
    useTranslations("TeamPage")

  const router =
    useRouter()

  const [busy, setBusy] =
    useState(false)

  const [error, setError] =
    useState<string | null>(null)
  const [joined, setJoined] =
    useState(false)

  async function join() {
    setBusy(true)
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
              token,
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

      setJoined(true)
      router.push("/dashboard")
      router.refresh()
    } catch {
      setError(t("errors.generic"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <Magnetic>
        <ProgressButton
          type="button"
          state={busy ? "loading" : joined ? "success" : error ? "error" : "idle"}
          errorLabel={t("join.join")}
          disabled={joined}
          onClick={() =>
            void join()
          }
        >
          <Users aria-hidden className="h-4 w-4" />
          {t("join.join")}
        </ProgressButton>
      </Magnetic>
      {error && (
        <p
          role="alert"
          className="tt-handoff mt-3 text-sm font-semibold text-red-200"
        >
          {error}
        </p>
      )}
    </div>
  )
}
