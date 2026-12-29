"use client"

import {
  AlertCircle,
  Send,
  ShieldAlert,
} from "lucide-react"
import {
  useRouter,
} from "next/navigation"
import {
  useState,
  type FormEvent,
} from "react"
import {
  useTranslations,
} from "next-intl"

import {
  SUPPORT_TICKET_CATEGORIES,
} from "@/types/support-ticket"
import { ProgressButton } from "@/components/motion"
import { useProgressState } from "@/components/auth/useProgressState"

interface CreateTicketResponse {
  ok: boolean

  data?: {
    ticket: {
      id: string
      ticketNumber: string
    }
  }

  error?: {
    code?: string
  }
}

export function CreateSupportTicketForm() {
  const t =
    useTranslations(
      "CreateSupportTicket",
    )

  const router =
    useRouter()
  const ui =
    useTranslations(
      "UiAccount.support",
    )
  const [
    flash,
    setFlash,
  ] = useProgressState()
  const [
    messageLength,
    setMessageLength,
  ] = useState(0)

  const [
    submitting,
    setSubmitting,
  ] = useState(false)

  const [
    errorCode,
    setErrorCode,
  ] = useState<
    string | null
  >(null)

  async function handleSubmit(
    event:
      FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (submitting) {
      return
    }

    const formData =
      new FormData(
        event.currentTarget,
      )

    setSubmitting(true)
    setErrorCode(null)

    try {
      const response =
        await fetch(
          "/api/support/tickets",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              subject:
                String(
                  formData.get(
                    "subject",
                  ) ?? "",
                ).trim(),

              category:
                String(
                  formData.get(
                    "category",
                  ) ?? "",
                ),

              message:
                String(
                  formData.get(
                    "message",
                  ) ?? "",
                ).trim(),
            }),
          },
        )

      const result =
        (await response.json()) as
          CreateTicketResponse

      if (
        !response.ok ||
        !result.ok ||
        !result.data?.ticket
      ) {
        setErrorCode(
          result.error?.code ??
            "support_ticket_creation_failed",
        )
        setFlash("error")

        return
      }

      setFlash("success", true)
      router.push(
        `/support/${result.data.ticket.id}`,
      )

      router.refresh()
    } catch (error) {
      console.error(
        "Support ticket error:",
        error,
      )

      setErrorCode(
        "network_error",
      )
      setFlash("error")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form
      onSubmit={
        handleSubmit
      }
      className="space-y-6"
    >
      {errorCode && (
        <div
          role="alert"
          className="tt-handoff flex gap-3 rounded-md border border-danger/30 bg-danger/10 p-4 text-sm text-danger"
        >
          <AlertCircle className="h-5 w-5 shrink-0" />

          {t.has(
            `errors.${errorCode}`,
          )
            ? t(
                `errors.${errorCode}`,
              )
            : t(
                "errors.support_ticket_creation_failed",
              )}
        </div>
      )}

      <div>
        <label
          htmlFor="subject"
          className="text-sm font-semibold text-white"
        >
          {t(
            "fields.subject",
          )}
        </label>

        <input
          id="subject"
          name="subject"
          required
          minLength={4}
          maxLength={160}
          className="tt-field mt-2"
          placeholder={
            t(
              "fields.subjectPlaceholder",
            )
          }
        />
      </div>

      <div>
        <label
          htmlFor="category"
          className="text-sm font-semibold text-white"
        >
          {t(
            "fields.category",
          )}
        </label>

        <select
          id="category"
          name="category"
          defaultValue="other"
          className="tt-field mt-2"
        >
          {SUPPORT_TICKET_CATEGORIES.map(
            (category) => (
              <option
                key={category}
                value={category}
              >
                {t(
                  `categories.${category}`,
                )}
              </option>
            ),
          )}
        </select>
      </div>

      <div>
        <label
          htmlFor="message"
          className="text-sm font-semibold text-white"
        >
          {t(
            "fields.message",
          )}
        </label>

        <p id="message-hint" className="mt-1 text-sm leading-6 text-muted">{ui("messageHint")}</p>

        <textarea
          id="message"
          name="message"
          required
          minLength={10}
          maxLength={10000}
          rows={7}
          onChange={event => setMessageLength(event.target.value.trim().length)}
          aria-describedby="message-hint message-never message-count"
          className="tt-field mt-2"
          placeholder={
            t(
              "fields.messagePlaceholder",
            )
          }
        />
        <div className="mt-2 flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <p id="message-never" className="flex min-w-0 gap-2 text-sm leading-5 text-warning">
            <ShieldAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
            {ui("tipNever")}
          </p>
          <p
            id="message-count"
            className={`tt-mono shrink-0 text-xs ${messageLength > 0 && messageLength < 10 ? "text-warning" : "text-muted"}`}
          >
            {messageLength > 0 && messageLength < 10
              ? ui("messageTooShort", { count: 10 - messageLength })
              : ui("messageCount", { count: messageLength, max: 10000 })}
          </p>
        </div>
      </div>

      <ProgressButton
        type="submit"
        state={submitting ? "loading" : flash}
        disabled={flash === "success"}
        loadingLabel={t("submitting")}
        className="w-full sm:w-auto"
      >
        <Send className="h-4 w-4" />
        {t("submit")}
      </ProgressButton>
    </form>
  )
}