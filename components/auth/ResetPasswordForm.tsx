// components/auth/ResetPasswordForm.tsx

"use client"

import Link from "next/link"
import {
  CheckCircle2,
  Eye,
  EyeOff,
  LockKeyhole,
} from "lucide-react"
import {
  FormEvent,
  useState,
} from "react"
import { useTranslations } from "next-intl"

import { Handoff, ProgressButton } from "@/components/motion"
import { useProgressState } from "./useProgressState"

interface ResetPasswordFormProps {
  token: string
}

interface ResetResponse {
  success: boolean
  message: string
  errors?: {
    password?: string[]
    confirmPassword?: string[]
    token?: string[]
  }
}

export function ResetPasswordForm({
  token,
}: ResetPasswordFormProps) {

  const t = useTranslations(
    "ResetPasswordForm",
  )
  const ui = useTranslations("UiAccount.auth")
  // Shape of the submit button after a failed attempt (shake).
  const [flash, setFlash] =
    useProgressState()

  const [password, setPassword] =
    useState("")
  const [
    confirmPassword,
    setConfirmPassword,
  ] = useState("")
  const [visible, setVisible] =
    useState(false)
  const [error, setError] =
    useState("")
  const [submitting, setSubmitting] =
    useState(false)
  const [complete, setComplete] =
    useState(false)

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    setError("")
    setSubmitting(true)

    try {
      const response =
        await fetch(
          "/api/auth/reset-password",
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body: JSON.stringify({
              token,
              password,
              confirmPassword,
            }),
          },
        )

      const data =
        (await response.json()) as
        ResetResponse

      if (!response.ok) {
        setError(
          data.errors?.password?.[0] ??
          data.errors
            ?.confirmPassword?.[0] ??
          data.message,
        )
        setFlash("error")

        return
      }

      setComplete(true)
    } catch {
      setError(
        t("errors.resetFailed"),
      )
      setFlash("error")
    } finally {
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
          className="tt-primary mt-6 w-full"
        >
          {t("complete.continue")}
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
      {error && (
        <div role="alert" className="tt-handoff rounded-md border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      <PasswordInput
        id="password"
        label={t("fields.password.label")}
        value={password}
        visible={visible}
        onChange={setPassword}
        onToggle={() =>
          setVisible(
            (current) =>
              !current,
          )
        }
        showLabel={t("password.show")}
        hideLabel={t("password.hide")}
      />

      <PasswordInput
        id="confirmPassword"
        label={t(
          "fields.confirmPassword.label",
        )}
        value={confirmPassword}
        visible={visible}
        onChange={
          setConfirmPassword
        }
        onToggle={() =>
          setVisible(
            (current) =>
              !current,
          )
        }
        showLabel={t(
          "password.showConfirmation",
        )}
        hideLabel={t(
          "password.hideConfirmation",
        )}
      />

      {confirmPassword.length > 0 && (
        <p
          aria-live="polite"
          className={`-mt-2 text-xs font-semibold ${confirmPassword === password ? "text-lime" : "text-warning"}`}
        >
          {confirmPassword === password ? ui("passwordsMatch") : ui("passwordsDiffer")}
        </p>
      )}

      <p className="text-xs leading-5 text-white/70">
        {t("passwordRequirements")}
      </p>

      <ProgressButton
        type="submit"
        state={submitting ? "loading" : flash}
        loadingLabel={t("actions.updating")}
        className="w-full"
      >
        {t("actions.update")}
      </ProgressButton>
    </form>
  )
}

interface PasswordInputProps {
  id: string
  label: string
  value: string
  visible: boolean
  onChange: (
    value: string,
  ) => void
  onToggle: () => void
  showLabel: string
  hideLabel: string
}

function PasswordInput({
  id,
  label,
  value,
  visible,
  onChange,
  onToggle,
  showLabel,
  hideLabel,
}: PasswordInputProps) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-2 block text-sm font-medium text-white"
      >
        {label}
      </label>

      <div className="relative">
        <LockKeyhole className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/70" />

        <input
          id={id}
          type={
            visible
              ? "text"
              : "password"
          }
          required
          autoComplete="new-password"
          value={value}
          onChange={(event) =>
            onChange(
              event.target.value,
            )
          }
          className="tt-field pl-11 pr-12"
        />

        <button
          type="button"
          onClick={onToggle}
          aria-label={
            visible
              ? hideLabel
              : showLabel
          }
          className="absolute right-0 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center text-white/70"
        >
          {visible ? (
            <EyeOff className="h-4 w-4" />
          ) : (
            <Eye className="h-4 w-4" />
          )}
        </button>
      </div>
    </div>
  )
}