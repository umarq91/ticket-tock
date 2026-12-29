"use client"

import {
  LoaderCircle,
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

import {
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_STATUSES,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from "@/types/support-ticket"
import { TabPill } from "@/components/motion"

interface AssigneeOption {
  id: string
  name: string
  role: string
}

interface StaffSupportTicketControlsProps {
  ticketId: string

  initialStatus:
    SupportTicketStatus

  initialPriority:
    SupportTicketPriority

  initialAssignedToId:
    | string
    | null

  assignees:
    AssigneeOption[]
}

export function StaffSupportTicketControls({
  ticketId,
  initialStatus,
  initialPriority,
  initialAssignedToId,
  assignees,
}: StaffSupportTicketControlsProps) {
  const t =
    useTranslations(
      "StaffSupportControls",
    )

  const ui =
    useTranslations(
      "UiDashboard.common",
    )

  const router =
    useRouter()

  const [
    status,
    setStatus,
  ] = useState(
    initialStatus,
  )

  const [
    priority,
    setPriority,
  ] = useState(
    initialPriority,
  )

  const [
    assignedToId,
    setAssignedToId,
  ] = useState(
    initialAssignedToId ??
      "",
  )

  const [
    saving,
    setSaving,
  ] = useState(false)

  const [
    error,
    setError,
  ] = useState<
    string | null
  >(null)

  async function updateTicket(
    updates: {
      status?:
        SupportTicketStatus

      priority?:
        SupportTicketPriority

      assignedToId?:
        string | null
    },
  ) {
    setSaving(true)
    setError(null)

    try {
      const response =
        await fetch(
          `/api/support/tickets/${ticketId}`,
          {
            method: "PATCH",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify(
                updates,
              ),
          },
        )

      const result =
        await response.json()

      if (
        !response.ok ||
        !result.ok
      ) {
        setError(
          result.error?.code ??
            "update_failed",
        )

        return false
      }

      router.refresh()
      return true
    } catch {
      setError(
        "network_error",
      )

      return false
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="tt-card p-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-bold text-white">
          {t("title")}
        </h2>

        <span aria-live="polite" className="inline-flex items-center gap-2 text-xs text-muted">
          {saving && (
            <>
              <LoaderCircle aria-hidden className="h-4 w-4 animate-spin text-lime" />
              {ui("saving")}
            </>
          )}
        </span>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="supportStatus"
            className="text-xs font-semibold text-white/80"
          >
            {t("status")}
          </label>

          <select
            id="supportStatus"
            value={status}
            disabled={saving}
            onChange={async (
              event,
            ) => {
              const nextStatus =
                event.target
                  .value as
                  SupportTicketStatus

              const previous =
                status

              setStatus(
                nextStatus,
              )

              const saved =
                await updateTicket({
                  status:
                    nextStatus,
                })

              if (!saved) {
                setStatus(
                  previous,
                )
              }
            }}
            className="tt-field mt-2"
          >
            {SUPPORT_TICKET_STATUSES.map(
              (option) => (
                <option
                  key={option}
                  value={option}
                >
                  {t(
                    `statuses.${option}`,
                  )}
                </option>
              ),
            )}
          </select>
        </div>

        <div className="sm:col-span-3 sm:order-last">
          <p
            id="supportPriorityLabel"
            className="text-xs font-semibold text-white/80"
          >
            {t("priority")}
          </p>

          <TabPill
            className="mt-2"
            size="sm"
            label={t("priority")}
            value={priority}
            onChange={async (
              value,
            ) => {
              if (saving || value === priority) {
                return
              }

              const nextPriority =
                value as
                  SupportTicketPriority

              const previous =
                priority

              setPriority(
                nextPriority,
              )

              const saved =
                await updateTicket({
                  priority:
                    nextPriority,
                })

              if (!saved) {
                setPriority(
                  previous,
                )
              }
            }}
            items={SUPPORT_TICKET_PRIORITIES.map(
              (option) => ({
                value: option,
                label: t(
                  `priorities.${option}`,
                ),
              }),
            )}
          />
        </div>

        <div>
          <label
            htmlFor="supportAssignee"
            className="text-xs font-semibold text-white/80"
          >
            {t("assignee")}
          </label>

          <select
            id="supportAssignee"
            value={
              assignedToId
            }
            disabled={saving}
            onChange={async (
              event,
            ) => {
              const nextAssignee =
                event.target
                  .value

              const previous =
                assignedToId

              setAssignedToId(
                nextAssignee,
              )

              const saved =
                await updateTicket({
                  assignedToId:
                    nextAssignee ||
                    null,
                })

              if (!saved) {
                setAssignedToId(
                  previous,
                )
              }
            }}
            className="tt-field mt-2"
          >
            <option value="">
              {t("unassigned")}
            </option>

            {assignees.map(
              (assignee) => (
                <option
                  key={
                    assignee.id
                  }
                  value={
                    assignee.id
                  }
                >
                  {assignee.name}
                  {" · "}
                  {t(
                    `roles.${assignee.role}`,
                  )}
                </option>
              ),
            )}
          </select>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-4 text-sm text-danger"
        >
          {t.has(
            `errors.${error}`,
          )
            ? t(
                `errors.${error}`,
              )
            : t(
                "errors.update_failed",
              )}
        </p>
      )}
    </section>
  )
}