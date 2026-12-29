// components/auth/SignInForm.tsx

"use client"

import Link from "next/link"
import {
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
} from "lucide-react"
import {
  FormEvent,
  useState,
} from "react"
import {
  signIn,
} from "next-auth/react"
import {
  useRouter,
} from "next/navigation"
import { useTranslations } from "next-intl"

import { ProgressButton } from "@/components/motion"
import { useProgressState } from "./useProgressState"

export function SignInForm({
  // Where to go after signing in (already checked by safeCallbackUrl).
  callbackUrl = "/dashboard",
}: {
  callbackUrl?: string
} = {}) {
  const router = useRouter()
  const t = useTranslations(
    "SignInForm",
  )

  const [email, setEmail] =
    useState("")
  const [password, setPassword] =
    useState("")
  const [
    showPassword,
    setShowPassword,
  ] = useState(false)
  const [error, setError] =
    useState("")
  const [submitting, setSubmitting] =
    useState(false)
  // Shape of the submit button after an attempt (check or shake).
  const [flash, setFlash] =
    useProgressState()

  const [
    googleSubmitting,
    setGoogleSubmitting,
  ] = useState(false)

  const [
    appleSubmitting,
    setAppleSubmitting,
  ] = useState(false)

  async function handleGoogleSignIn() {
    setError("")
    setGoogleSubmitting(true)

    try {
      await signIn(
        "google",
        {
          redirectTo:
            callbackUrl,
        },
      )
    } catch {
      setError(
        t(
          "errors.googleFailed",
        ),
      )

      setGoogleSubmitting(
        false,
      )
    }
  }

  async function handleAppleSignIn() {
    setError("")
    setAppleSubmitting(true)

    try {
      await signIn(
        "apple",
        {
          redirectTo:
            callbackUrl,
        },
      )
    } catch {
      setError(
        t("errors.appleFailed"),
      )

      setAppleSubmitting(
        false,
      )
    }
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    setError("")
    setSubmitting(true)

    try {
      const result =
        await signIn(
          "credentials",
          {
            email,
            password,
            redirect: false,
          },
        )

      if (
        !result ||
        result.error
      ) {
        setError(
          t("errors.invalidCredentials"),
        )
        setFlash("error")

        return
      }

      setFlash("success", true)
      router.push(callbackUrl)
      router.refresh()
    } catch {
      setError(
        t("errors.signInFailed"),
      )
      setFlash("error")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form
      method="post"
      onSubmit={handleSubmit}
      className="space-y-5"
    >
      <button
        type="button"
        onClick={
          handleGoogleSignIn
        }
        disabled={
          submitting ||
          googleSubmitting ||
          appleSubmitting
        }
        className="tt-secondary w-full"
      >
        {googleSubmitting ? (
          <LoaderCircle className="h-4 w-4 animate-spin" />
        ) : (
          <GoogleIcon />
        )}

        {googleSubmitting
          ? t(
            "oauth.googleConnecting",
          )
          : t(
            "oauth.continueWithGoogle",
          )}
      </button>

      <button
        type="button"
        onClick={
          handleAppleSignIn
        }
        disabled={
          submitting ||
          googleSubmitting ||
          appleSubmitting
        }
        className="tt-secondary w-full"
      >
        {appleSubmitting ? (
          <LoaderCircle className="h-4 w-4 animate-spin" />
        ) : (
          <AppleIcon />
        )}

        {appleSubmitting
          ? t(
            "oauth.appleConnecting",
          )
          : t(
            "oauth.continueWithApple",
          )}
      </button>

      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-white/10" />

        <span className="text-xs font-medium text-white/70">
          {t("oauth.or")}
        </span>

        <div className="h-px flex-1 bg-white/10" />
      </div>
      {error && (
        <div
          role="alert"
          className="tt-handoff rounded-md border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          {error}
        </div>
      )}

      <div>
        <label
          htmlFor="email"
          className="mb-2 block text-sm font-medium text-white"
        >
          {t("fields.email.label")}
        </label>

        <div className="relative">
          <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/70" />

          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) =>
              setEmail(
                event.target.value,
              )
            }
            placeholder={t(
              "fields.email.placeholder",
            )}
            className="tt-field pl-11"
          />
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <label
            htmlFor="password"
            className="block text-sm font-medium text-white"
          >
            {t("fields.password.label")}
          </label>

          <Link
            href="/forgot-password"
            className="-my-3 inline-flex min-h-11 items-center text-sm font-medium text-lime hover:text-white"
          >
            {t("forgotPassword")}
          </Link>
        </div>

        <div className="relative">
          <LockKeyhole className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/70" />

          <input
            id="password"
            name="password"
            type={
              showPassword
                ? "text"
                : "password"
            }
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) =>
              setPassword(
                event.target.value,
              )
            }
            placeholder={t(
              "fields.password.placeholder",
            )}
            className="tt-field pl-11 pr-12"
          />

          <button
            type="button"
            onClick={() =>
              setShowPassword(
                (current) =>
                  !current,
              )
            }
            className="absolute right-0 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center text-white/70 transition hover:text-white"
            aria-label={
              showPassword
                ? t("password.hide")
                : t("password.show")
            }
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      <ProgressButton
        type="submit"
        state={submitting ? "loading" : flash}
        disabled={
          googleSubmitting ||
          appleSubmitting ||
          flash === "success"
        }
        loadingLabel={t("actions.signingIn")}
        className="w-full"
      >
        {t("actions.signIn")}
      </ProgressButton>

      <p className="text-center text-sm text-white/78">
        {t("noAccount")}{" "}
        <Link
          href={
            callbackUrl === "/dashboard"
              ? "/signup"
              : `/signup?callbackUrl=${encodeURIComponent(callbackUrl)}`
          }
          className="font-semibold text-lime hover:text-white"
        >
          {t("createAccount")}
        </Link>
      </p>
    </form>
  )
}

function GoogleIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5"
    >
      <path
        fill="#4285F4"
        d="M21.6 12.23c0-.71-.06-1.4-.18-2.07H12v3.91h5.38a4.6 4.6 0 0 1-2 3.02v2.54h3.24c1.9-1.75 2.98-4.33 2.98-7.4Z"
      />

      <path
        fill="#34A853"
        d="M12 22c2.7 0 4.98-.9 6.64-2.43l-3.24-2.54c-.9.6-2.05.96-3.4.96-2.61 0-4.82-1.76-5.61-4.13H3.04v2.62A10 10 0 0 0 12 22Z"
      />

      <path
        fill="#FBBC05"
        d="M6.39 13.86A6.02 6.02 0 0 1 6.08 12c0-.65.11-1.28.31-1.86V7.52H3.04A10 10 0 0 0 2 12c0 1.61.39 3.14 1.04 4.48l3.35-2.62Z"
      />

      <path
        fill="#EA4335"
        d="M12 6.01c1.47 0 2.79.51 3.83 1.5l2.87-2.87A9.62 9.62 0 0 0 12 2a10 10 0 0 0-8.96 5.52l3.35 2.62C7.18 7.77 9.39 6.01 12 6.01Z"
      />
    </svg>
  )
}

function AppleIcon() {
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-5 w-5 fill-current"
        >
            <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.79 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.53 4.1ZM12.03 7.25C11.88 5.02 13.69 3.18 15.77 3c.29 2.58-2.34 4.5-3.74 4.25Z" />
        </svg>
    )
}