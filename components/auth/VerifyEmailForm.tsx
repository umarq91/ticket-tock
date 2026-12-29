// components/auth/VerifyEmailForm.tsx

"use client"

import Link from "next/link"
import {
  useState,
} from "react"
import { useTranslations } from "next-intl"

import { Handoff, ProgressButton } from "@/components/motion"

import { AuthFrame } from "./AuthFrame"

interface VerifyEmailFormProps {
  token: string
}

export function VerifyEmailForm({
  token,
}: VerifyEmailFormProps) {

  const t = useTranslations(
    "VerifyEmailForm",
  )

  const [status, setStatus] =
    useState<
      | "idle"
      | "loading"
      | "success"
      | "error"
    >("idle")

  const [message, setMessage] =
    useState("")

  async function verifyEmail() {
    setStatus("loading")
    setMessage("")

    try {
      const response =
        await fetch(
          "/api/auth/verify-email",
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

      await response.json()

      if (!response.ok) {
        setStatus("error")
        setMessage(
          t("error.description"),
        )

        return
      }

      setStatus("success")
      setMessage(
        t("success.description"),
      )
    } catch {
      setStatus("error")
      setMessage(
        t("error.network"),
      )
    }
  }

  if (status === "success") {
    return (
      <AuthFrame title={t("success.title")}>
        <Handoff>
          <p role="status" className="text-base leading-6 text-muted">{message}</p>
          <Link href="/dashboard" className="tt-primary mt-6 w-full">
            {t("success.continue")}
          </Link>
        </Handoff>
      </AuthFrame>
    )
  }

  if (status === "error") {
    return (
      <AuthFrame title={t("error.title")}>
        <Handoff>
          <p role="alert" className="text-base leading-6 text-danger">{message}</p>
          <Link href="/account" className="tt-primary mt-6 w-full">
            {t("error.accountSettings")}
          </Link>
        </Handoff>
      </AuthFrame>
    )
  }

  return (
    <AuthFrame title={t("initial.title")} description={t("initial.description")}>
      <ProgressButton
        type="button"
        onClick={verifyEmail}
        state={status === "loading" ? "loading" : "idle"}
        loadingLabel={t("actions.verifying")}
        className="w-full"
      >
        {t("actions.verify")}
      </ProgressButton>
    </AuthFrame>
  )
}
