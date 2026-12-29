// components/auth/ForgotPasswordForm.tsx

"use client"

import Link from "next/link"
import {
  ArrowLeft,
  CheckCircle2,
  Mail,
} from "lucide-react"
import {
  FormEvent,
  useState,
} from "react"
import { useTranslations } from "next-intl"

import { Handoff, ProgressButton } from "@/components/motion"

export function ForgotPasswordForm() {

  const t = useTranslations(
    "ForgotPasswordForm",
  )

  const [email, setEmail] =
    useState("")
  const [submitting, setSubmitting] =
    useState(false)
  const [complete, setComplete] =
    useState(false)

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()
    setSubmitting(true)

    try {
      await fetch(
        "/api/auth/forgot-password",
        {
          method: "POST",
          headers: {
            "Content-Type":
              "application/json",
          },
          body: JSON.stringify({
            email,
          }),
        },
      )
    } finally {
      setComplete(true)
      setSubmitting(false)
    }
  }

  if (complete) {
    return (
      <Handoff>
        <h2 className="flex items-center gap-2 text-xl font-bold text-white">
          <CheckCircle2 aria-hidden className="h-6 w-6 shrink-0 text-lime" />
          {t("complete.title")}
        </h2>

        <p className="mt-2 text-base leading-6 text-muted">
          {t("complete.description")}
        </p>

        <Link
          href="/signin"
          className="tt-secondary mt-6 w-full"
        >
          {t("returnToSignIn")}
        </Link>
      </Handoff>
    )
  }

  return (
    <form
      method="post"
      onSubmit={handleSubmit}
      className="space-y-5"
    >
      <div>
        <label
          htmlFor="email"
          className="mb-2 block text-sm font-medium text-white"
        >
          {t("fields.email.label")}
        </label>

        <div className="relative">
          <Mail className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/70" />

          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) =>
              setEmail(
                event.target.value,
              )
            }
            className="tt-field pl-11"
            placeholder={t(
              "fields.email.placeholder",
            )}
          />
        </div>
      </div>

      <ProgressButton
        type="submit"
        state={submitting ? "loading" : "idle"}
        loadingLabel={t("actions.sending")}
        className="w-full"
      >
        {t("actions.send")}
      </ProgressButton>

      <Link
        href="/signin"
        className="flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-white/80 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        {t("returnToSignIn")}
      </Link>
    </form>
  )
}