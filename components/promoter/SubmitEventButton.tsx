"use client"

import { TockMissionPromoBlock } from "@/components/tockmission/TockMissionPromo"
import {
  AlertCircle,
  CheckCircle2,
  Send,
} from "lucide-react"
import {
  useRouter,
} from "next/navigation"
import {
  useState,
} from "react"
import {
  useTranslations,
} from "next-intl"

import { Magnetic, ProgressButton } from "@/components/motion"

interface SubmitEventButtonProps {
  eventId: string
  status: string
}

interface SubmitEventResponse {
  ok: boolean

  event?: {
    id: string
    status: string
  }

  data?: {
    event?: {
      id: string
      status: string
    }
  }

  error?: {
    code?: string

    details?: {
      issues?: string[]
    }
  }
}

export function SubmitEventButton({
  eventId,
  status,
}: SubmitEventButtonProps) {
  const t =
    useTranslations(
      "SubmitEvent",
    )

  const router =
    useRouter()

  const [
    submitting,
    setSubmitting,
  ] = useState(false)

  const [
    submitted,
    setSubmitted,
  ] = useState(
    status ===
      "pending_review",
  )

  // Events from admins and approved promoters are published on submission.
  const [
    published,
    setPublished,
  ] = useState(
    status ===
      "published",
  )

  const [
    errorCode,
    setErrorCode,
  ] = useState<
    string | null
  >(null)

  const [
    issues,
    setIssues,
  ] = useState<string[]>(
    [],
  )

  const canSubmit =
    status === "draft" ||
    status === "rejected"

  async function handleSubmit() {
    if (
      submitting ||
      submitted ||
      !canSubmit
    ) {
      return
    }

    setSubmitting(true)
    setErrorCode(null)
    setIssues([])

    try {
      const response =
        await fetch(
          `/api/promoter/events/${eventId}/submit`,
          {
            method: "POST",
          },
        )

      const result =
        (await response.json()) as
          SubmitEventResponse

      if (
        !response.ok ||
        !result.ok
      ) {
        setErrorCode(
          result.error?.code ??
            "generic",
        )

        setIssues(
          result.error?.details
            ?.issues ?? [],
        )

        return
      }

      const resultStatus =
        result.event?.status ??
        result.data?.event
          ?.status

      if (
        resultStatus ===
        "published"
      ) {
        setPublished(true)
      } else {
        setSubmitted(true)
      }

      router.refresh()
    } catch (error) {
      console.error(
        "Submit event error:",
        error,
      )

      setErrorCode(
        "network",
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (
    published ||
    status ===
      "published"
  ) {
    return (
      <>
      <div className="flex items-start gap-3 rounded-md border border-[#c7ff1a]/20 bg-[#c7ff1a]/5 p-4">
        <CheckCircle2
          aria-hidden="true"
          className="mt-0.5 h-5 w-5 shrink-0 text-[#c7ff1a]"
        />

        <div>
          <p className="text-sm font-bold text-white">
            {t(
              "published.title",
            )}
          </p>

          <p className="mt-1 text-xs leading-5 text-white/78">
            {t(
              "published.description",
            )}
          </p>
        </div>
      </div>

      <TockMissionPromoBlock variant="afterPublish" />
      </>
    )
  }

  if (
    submitted ||
    status ===
      "pending_review"
  ) {
    return (
      <>
      <div className="flex items-start gap-3 rounded-md border border-[#c7ff1a]/20 bg-[#c7ff1a]/5 p-4">
        <CheckCircle2
          aria-hidden="true"
          className="mt-0.5 h-5 w-5 shrink-0 text-[#c7ff1a]"
        />

        <div>
          <p className="text-sm font-bold text-white">
            {t(
              "submitted.title",
            )}
          </p>

          <p className="mt-1 text-xs leading-5 text-white/78">
            {t(
              "submitted.description",
            )}
          </p>
        </div>
      </div>

      <TockMissionPromoBlock variant="afterPublish" />
      </>
    )
  }

  if (!canSubmit) {
    return (
      <div className="flex items-start gap-3 rounded-md border border-white/10 bg-white/[0.03] p-4">
        <AlertCircle
          aria-hidden="true"
          className="mt-0.5 h-5 w-5 shrink-0 text-white/70"
        />

        <div>
          <p className="text-sm font-bold text-white">
            {t(
              "unavailable.title",
            )}
          </p>

          <p className="mt-1 text-xs leading-5 text-white/75">
            {t(
              "unavailable.description",
            )}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full sm:w-auto">
      <Magnetic className="w-full sm:w-auto">
        <ProgressButton
          type="button"
          onClick={
            handleSubmit
          }
          disabled={
            submitting
          }
          state={submitting ? "loading" : "idle"}
          loadingLabel={t("submitting")}
          className="w-full disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          <Send
            aria-hidden="true"
            className="h-4 w-4"
          />
          {t("action")}
        </ProgressButton>
      </Magnetic>

      {errorCode && (
        <div
          role="alert"
          className="mt-4 max-w-md rounded-md border border-red-400/15 bg-red-400/5 p-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-red-300"
            />

            <div>
              <p className="text-xs font-semibold text-red-200">
                {t.has(
                  `errors.${errorCode}`,
                )
                  ? t(
                      `errors.${errorCode}`,
                    )
                  : t(
                      "errors.generic",
                    )}
              </p>

              {issues.length >
                0 && (
                <ul className="mt-3 space-y-2 text-xs leading-5 text-white/80">
                  {issues.map(
                    (
                      issue,
                      index,
                    ) => (
                      <li
                        key={`${issue}-${index}`}
                        className="flex gap-2"
                      >
                        <span
                          aria-hidden="true"
                          className="text-red-300"
                        >
                          •
                        </span>

                        <span>
                          {t.has(
                            `issues.${issue}`,
                          )
                            ? t(
                                `issues.${issue}`,
                              )
                            : issue}
                        </span>
                      </li>
                    ),
                  )}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}