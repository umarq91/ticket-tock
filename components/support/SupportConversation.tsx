"use client"

import {
  ChevronDown,
  Send,
} from "lucide-react"
import Link from "next/link"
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
  LocalDateTime,
} from "@/components/date/LocalDateTime"
import { Collapse, ProgressButton, Toggle } from "@/components/motion"
import { useProgressState } from "@/components/auth/useProgressState"

interface SupportMessageItem {
  id: string
  authorName: string
  authorRole: string
  body: string
  internalNote: boolean
  createdAt: string
}

interface SupportConversationProps {
  ticketId: string
  staff: boolean
  closed: boolean
  messages:
    SupportMessageItem[]
}

export function SupportConversation({
  ticketId,
  staff,
  closed,
  messages,
}: SupportConversationProps) {
  const t =
    useTranslations(
      "SupportConversation",
    )

  const router =
    useRouter()
  const ui =
    useTranslations(
      "UiAccount.support",
    )
  const tickets = useTranslations("SupportTickets")
  // Messages present on first render; later ones rise in (Handoff).
  const [initialIds] = useState(
    () => new Set(messages.map(message => message.id)),
  )
  const [showEarlier, setShowEarlier] = useState(false)
  const [internalNote, setInternalNote] = useState(false)
  const [flash, setFlash] = useProgressState()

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

  async function handleReply(
    event:
      FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (submitting) {
      return
    }

    const form =
      event.currentTarget

    const formData =
      new FormData(form)

    setSubmitting(true)
    setErrorCode(null)

    try {
      const response =
        await fetch(
          `/api/support/tickets/${ticketId}/messages`,
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              message:
                String(
                  formData.get(
                    "message",
                  ) ?? "",
                ).trim(),

              internalNote:
                staff &&
                formData.get(
                  "internalNote",
                ) === "on",
            }),
          },
        )

      const result =
        await response.json()

      if (
        !response.ok ||
        !result.ok
      ) {
        setErrorCode(
          result.error?.code ??
            "support_message_creation_failed",
        )
        setFlash("error")

        return
      }

      form.reset()
      setInternalNote(false)
      setFlash("success")
      router.refresh()
    } catch {
      setErrorCode(
        "network_error",
      )
      setFlash("error")
    } finally {
      setSubmitting(false)
    }
  }

  const renderMessage = (message: SupportMessageItem) => {
    const staffMessage =
      message.authorRole === "rep" ||
      message.authorRole === "admin"
    // The viewer's own side sits on the right, like any chat.
    const mine = staff ? staffMessage && !message.internalNote : !staffMessage
    const fresh = !initialIds.has(message.id)

    return (
      <li
        key={message.id}
        className={`flex ${mine ? "justify-end" : "justify-start"} ${fresh ? "tt-handoff" : ""}`}
      >
        <div
          className={`w-full max-w-[42rem] rounded-[12px] p-4 sm:p-5 ${
            message.internalNote
              ? "border border-dashed border-warning/40 bg-warning/5"
              : mine
                ? "border border-lime/25 bg-lime/[0.06] sm:rounded-br-[4px]"
                : staffMessage
                  ? "border border-line bg-surface sm:rounded-bl-[4px]"
                  : "border border-line bg-white/[0.03] sm:rounded-bl-[4px]"
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              aria-hidden
              className={`grid h-7 w-7 place-items-center rounded-full text-xs font-black ${staffMessage ? "bg-lime text-black" : "bg-white/10 text-white"}`}
            >
              {message.authorName.trim().charAt(0).toUpperCase()}
            </span>
            <p className="text-sm font-bold text-white">{message.authorName}</p>
            {staffMessage && (
              <span className="tt-chip" data-tone="lime">{t("supportTeam")}</span>
            )}
            {message.internalNote && (
              <span className="tt-chip" data-tone="warning">{t("internalNote")}</span>
            )}
            <span className="tt-mono ml-auto text-xs text-white/70">
              <LocalDateTime value={message.createdAt} />
            </span>
          </div>
          <p className="mt-3 whitespace-pre-line wrap-anywhere text-base leading-7 text-white/85">
            {message.body}
          </p>
        </div>
      </li>
    )
  }

  // Long threads fold their older messages away; the latest stay in view.
  const folded = messages.length > 6 ? messages.slice(0, messages.length - 4) : []
  const visible = messages.slice(folded.length)

  return (
    <div>
      {folded.length > 0 && (
        <>
          <button
            type="button"
            aria-expanded={showEarlier}
            aria-controls="earlier-messages"
            onClick={() => setShowEarlier(value => !value)}
            className="tt-expand-trigger mb-3"
          >
            {showEarlier ? ui("hideEarlier") : ui("showEarlier", { count: folded.length })}
            <ChevronDown aria-hidden className="tt-chevron h-4 w-4" />
          </button>
          <Collapse open={showEarlier} id="earlier-messages">
            <ol className="tt-stagger grid gap-4 pb-4">{folded.map(renderMessage)}</ol>
          </Collapse>
        </>
      )}
      <ol aria-live="polite" className="grid gap-4">{visible.map(renderMessage)}</ol>

      {!closed || staff ? (
        <form
          onSubmit={
            handleReply
          }
          className="tt-card mt-8 p-4 sm:p-5"
        >
          <label
            htmlFor="message"
            className="text-sm font-semibold text-white"
          >
            {t("reply")}
          </label>
          <textarea
            id="message"
            name="message"
            required
            maxLength={10000}
            rows={5}
            className="tt-field mt-2"
          />
          {staff && (
            <Toggle
              name="internalNote"
              checked={internalNote}
              onCheckedChange={setInternalNote}
              label={t("internalNoteOption")}
              className="mt-4"
            />
          )}
          {errorCode && (
            <p role="alert" className="tt-handoff mt-4 text-sm text-danger">
              {t.has(
                `errors.${errorCode}`,
              )
                ? t(
                    `errors.${errorCode}`,
                  )
                : t(
                    "errors.support_message_creation_failed",
                  )}
            </p>
          )}
          <div className="mt-5 flex justify-end">
            <ProgressButton
              type="submit"
              state={submitting ? "loading" : flash}
              loadingLabel={t("sending")}
            >
              <Send className="h-4 w-4" />
              {t("send")}
            </ProgressButton>
          </div>
        </form>
      ) : (
        <div className="mt-8 flex flex-col items-start gap-4 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted">{ui("statusHint.closed")}</p>
          <Link href="/support/new" className="tt-primary">{tickets("newTicket")}</Link>
        </div>
      )}
    </div>
  )
}
