"use client"

import {
  CheckCircle2,
  Mail,
} from "lucide-react"

import {
  type FormEvent,
  useState,
} from "react"

import {
  useRouter,
} from "next/navigation"

import {
  signOut,
} from "next-auth/react"

import {
  useTranslations,
} from "next-intl"

import { ProgressButton, Toggle } from "@/components/motion"
import { useProgressState } from "@/components/auth/useProgressState"

import { DetailsRow } from "@/components/ui/Page"

interface ApiResponse {
  success: boolean
  message: string
  requiresSignIn?: boolean

  errors?: Record<
    string,
    string[]
  >
}

/** Name and sign-in email. */
export function ProfileForm({ initialName, email }: { initialName: string, email: string }) {
  const router = useRouter()
  const t = useTranslations("MobileAccount")
  const ui = useTranslations("UiAccount")

  const [name, setName] = useState(initialName)
  const [profileMessage, setProfileMessage] = useState("")
  const [profileError, setProfileError] = useState("")
  const [savingProfile, setSavingProfile] = useState(false)
  const [profileFlash, setProfileFlash] = useProgressState()

  async function updateProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    setProfileMessage("")
    setProfileError("")
    setSavingProfile(true)

    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      })

      const data = (await response.json()) as ApiResponse

      if (!response.ok) {
        setProfileError(data.errors?.name?.[0] ?? t("profile.updateFailed"))
        setProfileFlash("error")
        return
      }

      setProfileMessage(t("profile.updated"))
      setProfileFlash("success")
      router.refresh()
    } catch {
      setProfileError(t("profile.updateFailed"))
      setProfileFlash("error")
    } finally {
      setSavingProfile(false)
    }
  }

  const nameChanged = name.trim() !== initialName.trim()

  return (
    <section id="profile" aria-label={t("profile.title")} className="scroll-mt-28">
      <form method="post" onSubmit={updateProfile} className="grid gap-5">
        <Message success={profileMessage} error={profileError} />

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="name" className="mb-2 block text-sm font-medium text-white">
              {t("profile.nameLabel")}
            </label>
            <input
              id="name"
              required
              autoComplete="name"
              value={name}
              onChange={event => setName(event.target.value)}
              className="tt-field"
            />
          </div>

          <div>
            <label htmlFor="accountEmail" className="mb-2 block text-sm font-medium text-white">
              {t("profile.emailLabel")}
            </label>
            <div className="relative">
              <Mail aria-hidden className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/65" />
              <input
                id="accountEmail"
                value={email}
                disabled
                aria-describedby="accountEmailHint"
                className="tt-field cursor-not-allowed pl-11"
              />
            </div>
            <p id="accountEmailHint" className="mt-2 text-xs leading-5 text-muted">{ui("profile.emailHint")}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <ProgressButton
            type="submit"
            variant={nameChanged ? "primary" : "secondary"}
            state={savingProfile ? "loading" : profileFlash}
            loadingLabel={t("profile.saving")}
          >
            {t("profile.save")}
          </ProgressButton>
          {nameChanged && !savingProfile && (
            <span className="tt-handoff text-xs font-semibold text-warning">{ui("profile.unsaved")}</span>
          )}
        </div>
      </form>
    </section>
  )
}

/** Change password, closed until asked for. */
export function PasswordRow() {
  const t = useTranslations("MobileAccount")
  const ui = useTranslations("UiAccount")

  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [passwordMessage, setPasswordMessage] = useState("")
  const [passwordError, setPasswordError] = useState("")
  const [savingPassword, setSavingPassword] = useState(false)
  const [passwordFlash, setPasswordFlash] = useProgressState()

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    setPasswordMessage("")
    setPasswordError("")
    setSavingPassword(true)

    try {
      const response = await fetch("/api/account/password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      })

      const data = (await response.json()) as ApiResponse

      if (!response.ok) {
        setPasswordError(
          data.errors?.currentPassword?.[0] ??
            data.errors?.newPassword?.[0] ??
            data.errors?.confirmPassword?.[0] ??
            t("password.updateFailed"),
        )
        setPasswordFlash("error")
        return
      }

      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")

      if (data.requiresSignIn) {
        setPasswordFlash("success", true)
        await signOut({ redirectTo: "/signin?reason=password-changed" })
        return
      }

      setPasswordMessage(t("password.updated"))
      setPasswordFlash("success")
    } catch {
      setPasswordError(t("password.updateFailed"))
      setPasswordFlash("error")
    } finally {
      setSavingPassword(false)
    }
  }

  return (
    <DetailsRow title={t("password.title")}>
      <p className="mb-5 max-w-2xl">{t("password.description")} {ui("security.passwordNote")}</p>
      <form method="post" onSubmit={updatePassword} className="grid max-w-2xl gap-5">
        <Message success={passwordMessage} error={passwordError} />

        <PasswordInput
          id="currentPassword"
          label={t("password.currentLabel")}
          value={currentPassword}
          visible={passwordVisible}
          onChange={setCurrentPassword}
        />

        <div className="grid gap-5 sm:grid-cols-2">
          <PasswordInput
            id="newPassword"
            label={t("password.newLabel")}
            value={newPassword}
            visible={passwordVisible}
            onChange={setNewPassword}
          />
          <div>
            <PasswordInput
              id="confirmPassword"
              label={t("password.confirmLabel")}
              value={confirmPassword}
              visible={passwordVisible}
              onChange={setConfirmPassword}
            />
            {confirmPassword.length > 0 && (
              <p
                aria-live="polite"
                className={`mt-2 text-xs font-semibold ${confirmPassword === newPassword ? "text-lime" : "text-warning"}`}
              >
                {confirmPassword === newPassword ? ui("auth.passwordsMatch") : ui("auth.passwordsDiffer")}
              </p>
            )}
          </div>
        </div>

        <Toggle
          checked={passwordVisible}
          onCheckedChange={setPasswordVisible}
          label={t("password.show")}
          className="max-w-sm"
        />

        <div>
          <ProgressButton
            type="submit"
            state={savingPassword ? "loading" : passwordFlash}
            loadingLabel={t("password.updating")}
          >
            {t("password.update")}
          </ProgressButton>
        </div>
      </form>
    </DetailsRow>
  )
}

function PasswordInput({
  id,
  label,
  value,
  visible,
  onChange,
}: {
  id: string
  label: string
  value: string
  visible: boolean
  onChange: (value: string) => void
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-medium text-white">
        {label}
      </label>
      <input
        id={id}
        required
        type={visible ? "text" : "password"}
        autoComplete={id === "currentPassword" ? "current-password" : "new-password"}
        value={value}
        onChange={event => onChange(event.target.value)}
        className="tt-field"
      />
    </div>
  )
}

function Message({
  success,
  error,
}: {
  success: string
  error: string
}) {
  if (!success && !error) {
    return null
  }

  return (
    <div
      role={error ? "alert" : "status"}
      className={
        error
          ? "tt-handoff rounded-md border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
          : "tt-handoff flex items-center gap-2 rounded-md border border-lime/20 bg-lime/10 px-4 py-3 text-sm text-lime"
      }
    >
      {!error && <CheckCircle2 className="h-4 w-4" />}
      {error || success}
    </div>
  )
}
