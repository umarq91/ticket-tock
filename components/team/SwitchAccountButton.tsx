"use client"

import {
  LoaderCircle,
  LogIn,
} from "lucide-react"
import {
  signOut,
} from "next-auth/react"
import {
  useState,
} from "react"

// On a team invite opened while signed in with another account: signs out,
// then opens Sign in, which comes back to the invite afterwards.
export function SwitchAccountButton({
  joinPath,
  label,
}: {
  joinPath: string
  label: string
}) {
  const [busy, setBusy] =
    useState(false)

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        setBusy(true)
        void signOut({
          callbackUrl:
            `/signin?callbackUrl=${encodeURIComponent(joinPath)}`,
        })
      }}
      className="tt-primary disabled:opacity-60"
    >
      {busy ? (
        <LoaderCircle className="h-4 w-4 animate-spin" />
      ) : (
        <LogIn className="h-4 w-4" />
      )}
      {label}
    </button>
  )
}
