// components/auth/SignUpForm.tsx

"use client"

import Link from "next/link"
import {
  Building2,
  Check,
  Eye,
  Gift,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
  Ticket,
  UserRound,
} from "lucide-react"
import {
  FormEvent,
  useState,
} from "react"
import {
  signIn,
} from "next-auth/react"
import { PRIMARY_TICKETING_ENABLED, TOCKMISSION_ENABLED } from "@/lib/features"
import {
  track,
} from "@vercel/analytics"
import { ProgressButton } from "@/components/motion"
import { useProgressState } from "./useProgressState"
import {
  useRouter,
} from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { ProducerBenefits } from "@/components/promoter/ProducerBenefits"
import { trackMetaEvent } from "@/lib/metaPixel"

function trackSignUp(
  name: "Sign-up started" | "Account created",
  role: string,
  method: "email" | "google" | "apple",
) {
  try {
    track(name, { role, method })
  } catch {
    // Analytics must never block sign-up.
  }

  // Meta: an email account is created right here. Google and Apple accounts
  // are created after the sign-in redirect, so "started" is the nearest step
  // the page sees for them.
  if (name === "Account created" || method !== "email") {
    trackMetaEvent("CompleteRegistration", { content_name: role, status: method })
  }
}

type RegistrationRole =
  | "customer"
  | "promoter"

interface FieldErrors {
  name?: string[]
  email?: string[]
  password?: string[]
  confirmPassword?: string[]
  role?: string[]
  acceptedTerms?: string[]
  acceptedPromoterTerms?: string[]
  referralCode?: string[]
}

interface RegistrationResponse {
  success: boolean
  message: string
  code?:
  | "disposable_email_not_allowed"
  | string
  errors?: FieldErrors
}

export function SignUpForm({
  initialRole = "customer",
  initialReferralCode = "",
  callbackUrl = "/dashboard",
}: {
  initialRole?: RegistrationRole
  // TockMission: filled in from a /r/<CODE> link.
  initialReferralCode?: string
  // Where to go once the account exists (already checked by the page).
  callbackUrl?: string
}) {
  const router = useRouter()

  const t = useTranslations("SignUpForm")
  const producerT = useTranslations("ProducerBenefits")
  const customerT = useTranslations("CustomerSignup")

  const currentLocale =
    useLocale()

  const emailLocale =
    currentLocale === "es"
      ? "es"
      : currentLocale ===
        "pt-BR" ||
        currentLocale === "pt"
        ? "pt-BR"
        : "en"

  const [referralCode, setReferralCode] =
    useState(initialReferralCode)

  const [role, setRole] =
    useState<RegistrationRole>(
      PRIMARY_TICKETING_ENABLED ? initialRole : "customer",
    )

  const [name, setName] =
    useState("")
  const [email, setEmail] =
    useState("")
  const [password, setPassword] =
    useState("")
  const [
    confirmPassword,
    setConfirmPassword,
  ] = useState("")
  const [
    acceptedTerms,
    setAcceptedTerms,
  ] = useState(false)
  const [
    acceptedPromoterTerms,
    setAcceptedPromoterTerms,
  ] = useState(false)
  const [
    showPassword,
    setShowPassword,
  ] = useState(false)
  const [
    showConfirmPassword,
    setShowConfirmPassword,
  ] = useState(false)
  const [errors, setErrors] =
    useState<FieldErrors>({})
  const [message, setMessage] =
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

  async function handleGoogleSignUp() {
    setErrors({})
    setMessage("")

    if (!acceptedTerms) {
      const termsError =
        t(
          "errors.acceptTerms",
        )

      setErrors({
        acceptedTerms: [
          termsError,
        ],
      })

      setMessage(
        termsError,
      )

      return
    }

    if (
      role === "promoter" &&
      !acceptedPromoterTerms
    ) {
      const promoterTermsError =
        t(
          "errors.acceptPromoterTerms",
        )

      setErrors({
        acceptedPromoterTerms: [
          promoterTermsError,
        ],
      })

      setMessage(
        promoterTermsError,
      )

      return
    }

    setGoogleSubmitting(true)

    try {
      const response =
        await fetch(
          "/api/auth/oauth-intent",
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body: JSON.stringify({
              role,
              acceptedTerms,
              acceptedPromoterTerms,
              locale:
                emailLocale,
              ...(TOCKMISSION_ENABLED && referralCode.trim()
                ? { referralCode: referralCode.trim() }
                : {}),
            }),
          },
        )

      if (!response.ok) {
        setMessage(
          t(
            "errors.googleFailed",
          ),
        )

        return
      }

      trackSignUp("Sign-up started", role, "google")

      await signIn(
        "google",
        {
          redirectTo:
            callbackUrl,
        },
      )
    } catch {
      setMessage(
        t(
          "errors.googleFailed",
        ),
      )
    } finally {
      setGoogleSubmitting(
        false,
      )
    }
  }

  async function handleAppleSignUp() {
    setErrors({})
    setMessage("")

    if (!acceptedTerms) {
      const termsError =
        t(
          "errors.acceptTerms",
        )

      setErrors({
        acceptedTerms: [
          termsError,
        ],
      })

      setMessage(
        termsError,
      )

      return
    }

    if (
      role === "promoter" &&
      !acceptedPromoterTerms
    ) {
      const promoterTermsError =
        t(
          "errors.acceptPromoterTerms",
        )

      setErrors({
        acceptedPromoterTerms: [
          promoterTermsError,
        ],
      })

      setMessage(
        promoterTermsError,
      )

      return
    }

    setAppleSubmitting(true)

    try {
      const response =
        await fetch(
          "/api/auth/oauth-intent",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              role,
              acceptedTerms,
              acceptedPromoterTerms,
              locale:
                emailLocale,
              ...(TOCKMISSION_ENABLED && referralCode.trim()
                ? { referralCode: referralCode.trim() }
                : {}),
            }),
          },
        )

      if (!response.ok) {
        setMessage(
          t("errors.appleFailed"),
        )

        return
      }

      trackSignUp("Sign-up started", role, "apple")

      await signIn(
        "apple",
        {
          redirectTo:
            callbackUrl,
        },
      )
    } catch {
      setMessage(
        t("errors.appleFailed"),
      )
    } finally {
      setAppleSubmitting(
        false,
      )
    }
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    setErrors({})
    setMessage("")
    setSubmitting(true)

    try {
      const response =
        await fetch(
          "/api/auth/register",
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body: JSON.stringify({
              name,
              email,
              password,
              confirmPassword,
              role,
              acceptedTerms,
              acceptedPromoterTerms,
              ...(TOCKMISSION_ENABLED && referralCode.trim()
                ? { referralCode: referralCode.trim() }
                : {}),
            }),
          },
        )

      const data =
        (await response.json()) as
        RegistrationResponse

      if (!response.ok) {
        setFlash("error")

        if (
          data.code ===
          "disposable_email_not_allowed"
        ) {
          const disposableEmailError =
            t(
              "errors.disposableEmail",
            )

          setErrors({
            ...(data.errors ?? {}),
            email: [
              disposableEmailError,
            ],
          })

          setMessage(
            disposableEmailError,
          )

          return
        }

        if (
          data.code ===
          "referral_code_invalid"
        ) {
          const referralError =
            t("fields.referralCode.invalid")

          setErrors({
            referralCode: [
              referralError,
            ],
          })

          setMessage(
            referralError,
          )

          return
        }

        setErrors(
          data.errors ?? {},
        )

        setMessage(
          data.message,
        )

        return
      }

      trackSignUp("Account created", role, "email")
      setFlash("success", true)

      const signInResult =
        await signIn(
          "credentials",
          {
            email,
            password,
            redirect: false,
          },
        )

      if (
        !signInResult ||
        signInResult.error
      ) {
        router.push(
          callbackUrl === "/dashboard"
            ? "/signin?registered=true"
            : `/signin?registered=true&callbackUrl=${encodeURIComponent(callbackUrl)}`,
        )

        return
      }

      router.push(callbackUrl)
      router.refresh()
    } catch {
      setMessage(
        t("errors.createFailed"),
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
      {PRIMARY_TICKETING_ENABLED && <div className="lg:hidden">
        <p className="text-base font-bold text-white">{role === "promoter" ? producerT("title") : customerT("title")}</p>
        <p className="mt-1 text-sm text-lime">{role === "promoter" ? producerT("highlight") : customerT("tagline")}</p>
      </div>}
      {PRIMARY_TICKETING_ENABLED && <div>
        <p className="mb-3 text-sm font-medium text-white">
          {t("rolePrompt")}
        </p>

        <div className="grid grid-cols-2 gap-3">
          <RoleButton
            selected={
              role === "customer"
            }
            icon={Ticket}
            title={t("roles.customer.description")}
            description={t("roles.customer.title")}
            onClick={() => {
              setRole("customer")
              setAcceptedPromoterTerms(
                false,
              )
            }}
          />

          <RoleButton
            selected={
              role === "promoter"
            }
            icon={Building2}
            title={t("roles.promoter.description")}
            description={t("roles.promoter.title")}
            onClick={() =>
              setRole("promoter")
            }
          />
        </div>
      </div>}

      {role === "promoter" && (
        <>
          <details className="rounded-md border border-lime/25 bg-lime/5 p-3 lg:hidden">
            <summary className="cursor-pointer text-sm font-bold text-lime focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime">{producerT("eyebrow")}</summary>
            <div className="mt-3"><ProducerBenefits compact /></div>
          </details>
        </>
      )}

      {message && (
        <div
          role="alert"
          className="rounded-md border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          {message}
        </div>
      )}

      <div>
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={acceptedTerms}
            onChange={(event) =>
              setAcceptedTerms(
                event.target.checked,
              )
            }
            className="peer sr-only"
          />

          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border border-white/50 text-transparent transition peer-checked:bg-lime peer-checked:text-black peer-focus-visible:ring-2 peer-focus-visible:ring-lime">
            <Check className="h-4 w-4" strokeWidth={3} />
          </span>

          <span className="text-sm leading-5 text-white/80">
            {t("terms.agreeTo")}{" "}

            <Link
              href="/terms"
              target="_blank"
              className="text-white underline decoration-white/40 underline-offset-2 hover:text-lime"
            >
              {t("terms.customerTerms")}
            </Link>

            {", "}

            <Link
              href="/refunds"
              target="_blank"
              className="text-white underline decoration-white/40 underline-offset-2 hover:text-lime"
            >
              {t("terms.refundPolicy")}
            </Link>

            {", "}

            <Link
              href="/acceptable-use"
              target="_blank"
              className="text-white underline decoration-white/40 underline-offset-2 hover:text-lime"
            >
              {t("terms.acceptableUse")}
            </Link>

            {`, ${t("terms.and")} `}

            <Link
              href="/copyright"
              target="_blank"
              className="text-white underline decoration-white/40 underline-offset-2 hover:text-lime"
            >
              {t("terms.copyrightPolicy")}
            </Link>

            {`. ${t("terms.acknowledge")} `}

            <Link
              href="/privacy"
              target="_blank"
              className="text-white underline decoration-white/40 underline-offset-2 hover:text-lime"
            >
              {t("terms.privacyPolicy")}
            </Link>

            {"."}
          </span>
        </label>

        {errors.acceptedTerms?.[0] && (
          <p className="mt-2 text-sm text-danger">
            {
              errors
                .acceptedTerms[0]
            }
          </p>
        )}

        {role === "promoter" && (
          <div className="mt-4">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={
                  acceptedPromoterTerms
                }
                onChange={(event) =>
                  setAcceptedPromoterTerms(
                    event.target.checked,
                  )
                }
                className="peer sr-only"
              />

              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border border-white/50 text-transparent transition peer-checked:bg-lime peer-checked:text-black peer-focus-visible:ring-2 peer-focus-visible:ring-lime">
                <Check className="h-4 w-4" strokeWidth={3} />
              </span>

              <span className="text-sm leading-5 text-white/80">
                {t("promoterTerms.agreeTo")}{" "}

                <Link
                  href="/promoter-terms"
                  target="_blank"
                  className="text-white underline decoration-white/40 underline-offset-2 hover:text-lime"
                >
                  {t("promoterTerms.agreement")}
                </Link>

                {` ${t("terms.and")} `}

                <Link
                  href="/payouts"
                  target="_blank"
                  className="text-white underline decoration-white/40 underline-offset-2 hover:text-lime"
                >
                  {t("promoterTerms.payoutPolicy")}
                </Link>

                {"."}
              </span>
            </label>

            {errors
              .acceptedPromoterTerms?.[0] && (
                <p className="mt-2 text-sm text-danger">
                  {
                    errors
                      .acceptedPromoterTerms[0]
                  }
                </p>
              )}
          </div>
        )}
      </div>

      {PRIMARY_TICKETING_ENABLED && TOCKMISSION_ENABLED && (
        <FormField
          id="referralCode"
          value={referralCode}
          onChange={setReferralCode}
          label={t("fields.referralCode.label")}
          placeholder={t("fields.referralCode.placeholder")}
          autoComplete="off"
          icon={Gift}
          required={false}
          error={errors.referralCode?.[0]}
        />
      )}

      <button
        type="button"
        onClick={
          handleGoogleSignUp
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
          handleAppleSignUp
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

        <span className="text-xs font-medium text-white/60">
          {t("oauth.orEmail")}
        </span>

        <div className="h-px flex-1 bg-white/10" />
      </div>

      <FormField
        id="name"
        value={name}
        onChange={setName}
        label={t("fields.name.label")}
        placeholder={t("fields.name.placeholder")}
        autoComplete="name"
        icon={UserRound}
        error={errors.name?.[0]}
      />

      <FormField
        id="email"
        label={t("fields.email.label")}
        placeholder={t("fields.email.placeholder")}
        type="email"
        value={email}
        onChange={setEmail}
        autoComplete="email"
        icon={Mail}
        error={errors.email?.[0]}
      />

      <PasswordField
        id="password"
        label={t("fields.password.label")}
        value={password}
        onChange={setPassword}
        visible={showPassword}
        showLabel={t("password.show")}
        hideLabel={t("password.hide")}
        onToggle={() =>
          setShowPassword(
            (current) =>
              !current,
          )
        }
        autoComplete="new-password"
        error={errors.password?.[0]}
      />

      <PasswordField
        id="confirmPassword"
        label={t("fields.confirmPassword.label")}
        value={confirmPassword}
        onChange={setConfirmPassword}
        visible={
          showConfirmPassword
        }
        showLabel={t("password.showConfirmation")}
        hideLabel={t("password.hideConfirmation")}
        onToggle={() =>
          setShowConfirmPassword(
            (current) =>
              !current,
          )
        }
        autoComplete="new-password"
        error={
          errors.confirmPassword?.[0]
        }
      />

      <p className="-mt-2 text-xs leading-5 text-white/70">
        {t("passwordRequirements")}
      </p>

      <ProgressButton
        type="submit"
        state={submitting ? "loading" : flash}
        disabled={
          googleSubmitting ||
          appleSubmitting ||
          flash === "success"
        }
        loadingLabel={t("actions.creating")}
        className="w-full"
      >
        {role === "promoter"
          ? t("actions.createPromoter")
          : t("actions.create")}
      </ProgressButton>

      <p className="text-center text-sm text-white/78">
        {t("existingAccount")}{" "}

        <Link
          href={
            callbackUrl === "/dashboard"
              ? "/signin"
              : `/signin?callbackUrl=${encodeURIComponent(callbackUrl)}`
          }
          className="font-semibold text-lime hover:text-white"
        >
          {t("signIn")}
        </Link>
      </p>
    </form>
  )
}

interface RoleButtonProps {
  selected: boolean
  icon: typeof Ticket
  title: string
  description: string
  onClick: () => void
}

function RoleButton({
  selected,
  icon: Icon,
  title,
  description,
  onClick,
}: RoleButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={
        selected
          ? "relative rounded-md border border-lime bg-lime/10 p-4 text-left"
          : "relative rounded-md border border-white/10 bg-white/[0.03] p-4 text-left transition hover:border-white/20"
      }
    >
      {selected && (
        <span className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-lime text-black">
          <Check className="h-3 w-3" />
        </span>
      )}

      <Icon
        className={
          selected
            ? "h-5 w-5 text-lime"
            : "h-5 w-5 text-white/70"
        }
      />

      <p className="mt-3 text-sm font-semibold text-white">
        {title}
      </p>

      <p className="mt-0.5 text-xs text-white/70">
        {description}
      </p>
    </button>
  )
}

interface FormFieldProps {
  id: string
  label: string
  type?: string
  value: string
  onChange: (
    value: string,
  ) => void
  placeholder: string
  autoComplete: string
  icon: typeof Mail
  error?: string
  required?: boolean
}

function FormField({
  id,
  label,
  type = "text",
  value,
  onChange,
  placeholder,
  autoComplete,
  icon: Icon,
  error,
  required = true,
}: FormFieldProps) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-2 block text-sm font-medium text-white"
      >
        {label}
      </label>

      <div className="relative">
        <Icon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/70" />

        <input
          id={id}
          name={id}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          type={type}
          required={required}
          value={value}
          onChange={(event) =>
            onChange(
              event.target.value,
            )
          }
          placeholder={placeholder}
          autoComplete={autoComplete}
          className="tt-field pl-11"
        />
      </div>

      {error && (
        <p id={`${id}-error`} className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  )
}

interface PasswordFieldProps {
  id: string
  label: string
  value: string
  onChange: (
    value: string,
  ) => void
  visible: boolean
  onToggle: () => void
  autoComplete: string
  error?: string
  showLabel: string
  hideLabel: string
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  visible,
  onToggle,
  autoComplete,
  error,
  showLabel,
  hideLabel,
}: PasswordFieldProps) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-2 block text-sm font-medium text-white"
      >
        {label}
      </label>

      <div className="relative">
        <LockKeyhole className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/70" />

        <input
          id={id}
          name={id}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          type={
            visible
              ? "text"
              : "password"
          }
          required
          value={value}
          onChange={(event) =>
            onChange(
              event.target.value,
            )
          }
          autoComplete={autoComplete}
          className="tt-field pl-11 pr-12"
        />

        <button
          type="button"
          onClick={onToggle}
          className="absolute right-0 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center text-white/70 transition hover:text-white"
          aria-label={
            visible
              ? hideLabel
              : showLabel
          }
        >
          {visible ? (
            <EyeOff className="h-4 w-4" />
          ) : (
            <Eye className="h-4 w-4" />
          )}
        </button>
      </div>

      {error && (
        <p id={`${id}-error`} className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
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
