"use client"

import { ProgressButton } from "@/components/motion"
import { ticketActionClass } from "@/components/ui/ActionTicket"

import {
  CheckCircle2,
  Mail,
} from "lucide-react"

import {
  useState,
} from "react"

import {
  useTranslations,
} from "next-intl"

/** Sends the verification email. `onTicket`: on the lime ActionTicket. */
export function EmailVerificationButton({ onTicket = false }: { onTicket?: boolean }) {
  const t =
    useTranslations(
      "MobileAccount.status",
    )
  const ui = useTranslations("UiAccount.profile")

  const [
    loading,
    setLoading,
  ] = useState(false)

  const [
    message,
    setMessage,
  ] = useState("")

  const [
    error,
    setError,
  ] = useState("")

  async function sendEmail() {
    setLoading(true)
    setMessage("")
    setError("")

    try {
      const response =
        await fetch(
          "/api/auth/send-verification",
          {
            method:
              "POST",
          },
        )

      if (!response.ok) {
        setError(
          t(
            "verificationFailed",
          ),
        )

        return
      }

      setMessage(
        t(
          "verificationSent",
        ),
      )
    } catch {
      setError(
        t(
          "verificationFailed",
        ),
      )
    } finally {
      setLoading(
        false,
      )
    }
  }

  const button = (
    <ProgressButton
      type="button"
      variant={onTicket ? "secondary" : "primary"}
      onClick={sendEmail}
      state={loading ? "loading" : message ? "success" : error ? "error" : "idle"}
      loadingLabel={t("sending")}
      successLabel={ui("verifySent")}
      errorLabel={t("sendVerification")}
      disabled={Boolean(message)}
      className={onTicket ? ticketActionClass : ""}
    >
      <Mail aria-hidden className="h-4 w-4 shrink-0" />
      {t("sendVerification")}
    </ProgressButton>
  )

  if (onTicket) {
    return (
      <>
        {button}
        {message && (
          <p role="status" className="tt-handoff flex items-center justify-center gap-2 text-sm font-semibold">
            <CheckCircle2 aria-hidden className="h-4 w-4 shrink-0" />{message}
          </p>
        )}
        {error && (
          <p role="alert" className="tt-handoff rounded-md bg-background p-3 text-sm text-white">{error}</p>
        )}
      </>
    )
  }

  return (
    <div className="mt-5">
      {message && (
        <p role="status" className="mb-3 flex items-center gap-2 text-xs text-lime">
          <CheckCircle2 aria-hidden className="h-4 w-4" />{message}
        </p>
      )}
      {error && <p role="alert" className="mb-3 text-xs text-danger">{error}</p>}
      {button}
    </div>
  )
}
