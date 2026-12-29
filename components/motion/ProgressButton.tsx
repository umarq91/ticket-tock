"use client"

import { AlertCircle, LoaderCircle } from "lucide-react"
import { useTranslations } from "next-intl"
import { useFormStatus } from "react-dom"
import type { ButtonHTMLAttributes, ReactNode } from "react"

export type ProgressState = "idle" | "loading" | "success" | "error"

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  state?: ProgressState
  /** 0–1 for a real upload/progress; leave out for an indeterminate sweep. */
  progress?: number
  variant?: "primary" | "secondary"
  loadingLabel?: ReactNode
  successLabel?: ReactNode
  errorLabel?: ReactNode
}

function Check() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="tt-check h-[1.1rem] w-[1.1rem]" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

/**
 * A button that turns into its own progress bar: the label slides away, a
 * fill sweeps (or tracks `progress`), then a drawn check or a shake.
 * Keeps its width so the layout never jumps.
 */
export function ProgressButton({ state = "idle", progress, variant = "primary", loadingLabel, successLabel, errorLabel, className = "", children, disabled, ...rest }: Props) {
  const t = useTranslations("Motion")
  const busy = state === "loading"
  const fill = state === "success" ? 1 : state === "loading" ? progress ?? 0 : 0
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      data-state={state}
      data-indeterminate={progress === undefined}
      className={`${variant === "primary" ? "tt-primary" : "tt-secondary"} tt-progress-btn ${className}`}
    >
      <span aria-hidden className="tt-progress-btn__fill" style={{ "--p": fill } as React.CSSProperties} />
      <span className="tt-progress-btn__label">{children}</span>
      <span className="tt-progress-btn__status" aria-live="polite">
        {state === "loading" && <><LoaderCircle aria-hidden className="tt-spin h-4 w-4" />{loadingLabel ?? t("working")}{progress !== undefined && <span className="tabular-nums">{Math.round(progress * 100)}%</span>}</>}
        {state === "success" && <><Check />{successLabel ?? t("success")}</>}
        {state === "error" && <><AlertCircle aria-hidden className="h-4 w-4" />{errorLabel ?? t("failed")}</>}
      </span>
    </button>
  )
}

/** A submit button for server-action forms: shows progress while the form is pending. */
export function SubmitProgressButton(props: Omit<Props, "state" | "type">) {
  const { pending } = useFormStatus()
  return <ProgressButton {...props} type="submit" state={pending ? "loading" : "idle"} />
}
