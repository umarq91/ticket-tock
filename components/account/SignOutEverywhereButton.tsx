// components/account/SignOutEverywhereButton.tsx

"use client"

import {
  LoaderCircle,
  LogOut,
} from "lucide-react"
import {
  signOut,
} from "next-auth/react"
import {
  useTranslations,
} from "next-intl"
import {
  useState,
} from "react"

import { HoldToConfirm } from "@/components/motion"

/** Ends every session (press and hold, since it signs this device out too). */
export function SignOutEverywhereButton() {
  const t = useTranslations("UiAccount.security")
  const [loading, setLoading] =
    useState(false)
  const [error, setError] =
    useState("")

  async function handleSignOut() {
    setLoading(true)
    setError("")

    try {
      const response =
        await fetch(
          "/api/account/sign-out-everywhere",
          {
            method: "POST",
          },
        )

      const data =
        (await response.json()) as {
          success: boolean
          message: string
        }

      if (!response.ok) {
        setError(
          data.message,
        )

        return
      }

      await signOut({
        redirectTo:
          "/signin?reason=signed-out-everywhere",
      })
    } catch {
      setError(
        t("signOutFailed"),
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      {error && (
        <p role="alert" className="tt-handoff mb-3 text-sm text-danger">
          {error}
        </p>
      )}

      <HoldToConfirm
        onConfirm={() => void handleSignOut()}
        disabled={loading}
        holdingLabel={t("signOutHolding")}
        doneLabel={t("signingOut")}
      >
        <span className="inline-flex items-center gap-2">
        {loading ? (
          <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" />
        ) : (
          <LogOut aria-hidden className="h-4 w-4" />
        )}
        {loading ? t("signingOut") : t("signOutHold")}
        </span>
      </HoldToConfirm>
    </div>
  )
}
