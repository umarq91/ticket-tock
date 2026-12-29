"use client"

import {
  formatInTimeZone,
  fromZonedTime,
} from "date-fns-tz"
import {
  CalendarClock,
  CheckCircle2,
  LoaderCircle,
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
  DateTimePicker,
} from "@/components/ui/DateTimePicker"

interface EditEventDatesPanelProps {
  eventId: string
  status: string
  timezone: string
  startsAt: string
  endsAt: string | null
  salesStartAt: string | null
  salesEndAt: string | null
}

interface RescheduleResponse {
  ok: boolean
  error?: string
  field?: string | null
  summary?: {
    eventDateChanged: boolean
    ticketTiersAdjusted: number
    priceDropsAdjusted: number
    emailsSent: number
  }
}

const EDITABLE = [
  "draft",
  "pending_review",
  "rejected",
  "published",
  "paused",
]

const FIELDS = [
  "startsAt",
  "endsAt",
  "salesStartAt",
  "salesEndAt",
] as const

type Field = (typeof FIELDS)[number]

export function EditEventDatesPanel({
  eventId,
  status,
  timezone,
  startsAt,
  endsAt,
  salesStartAt,
  salesEndAt,
}: EditEventDatesPanelProps) {
  const t =
    useTranslations(
      "EditEventDates",
    )

  const router =
    useRouter()

  const [
    saving,
    setSaving,
  ] = useState(false)

  const [
    errorCode,
    setErrorCode,
  ] = useState<string | null>(null)

  const [
    fieldErrors,
    setFieldErrors,
  ] = useState<Partial<Record<Field, string>>>({})

  const [
    savedSummary,
    setSavedSummary,
  ] = useState<RescheduleResponse["summary"] | null>(null)

  const [
    nowValue,
  ] = useState(() =>
    formatInTimeZone(
      new Date(),
      timezone,
      "yyyy-MM-dd'T'HH:mm",
    ),
  )

  // The event's start and end as currently picked, for the sales-end
  // shortcuts ("At event end" / "At event start", Cantina item 2).
  const [
    picked,
    setPicked,
  ] = useState(() => ({
    startsAt: startsAt
      ? formatInTimeZone(
        new Date(startsAt),
        timezone,
        "yyyy-MM-dd'T'HH:mm",
      )
      : "",
    endsAt: endsAt
      ? formatInTimeZone(
        new Date(endsAt),
        timezone,
        "yyyy-MM-dd'T'HH:mm",
      )
      : "",
  }))

  if (!EDITABLE.includes(status)) {
    return null
  }

  const toLocal = (
    value: string | null,
  ) =>
    value
      ? formatInTimeZone(
        new Date(value),
        timezone,
        "yyyy-MM-dd'T'HH:mm",
      )
      : undefined

  const initial: Record<Field, string | undefined> = {
    startsAt: toLocal(startsAt),
    endsAt: toLocal(endsAt),
    salesStartAt: toLocal(salesStartAt),
    salesEndAt: toLocal(salesEndAt),
  }

  function message(code: string) {
    return t.has(`errors.${code}`)
      ? t(`errors.${code}`)
      : t("errors.generic")
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (saving) {
      return
    }

    const formData =
      new FormData(event.currentTarget)

    const values = Object.fromEntries(
      FIELDS.map((field) => [
        field,
        String(formData.get(field) ?? ""),
      ]),
    ) as Record<Field, string>

    const missing =
      FIELDS.filter(
        (field) => !values[field],
      )

    if (missing.length > 0) {
      setFieldErrors(
        Object.fromEntries(
          missing.map((field) => [
            field,
            "date_required",
          ]),
        ),
      )
      setErrorCode("check_dates")
      return
    }

    setSaving(true)
    setErrorCode(null)
    setFieldErrors({})
    setSavedSummary(null)

    try {
      const response =
        await fetch(
          `/api/promoter/events/${eventId}/schedule`,
          {
            method: "PATCH",
            headers: {
              "Content-Type":
                "application/json",
            },
            body: JSON.stringify(
              Object.fromEntries(
                FIELDS.map((field) => [
                  field,
                  fromZonedTime(
                    values[field],
                    timezone,
                  ).toISOString(),
                ]),
              ),
            ),
          },
        )

      const result =
        (await response.json()) as
          RescheduleResponse

      if (
        !response.ok ||
        !result.ok
      ) {
        const code =
          result.error ?? "generic"

        if (
          result.field &&
          (FIELDS as readonly string[]).includes(
            result.field,
          )
        ) {
          setFieldErrors({
            [result.field]: code,
          })
          setErrorCode("check_dates")
        } else {
          setErrorCode(code)
        }

        return
      }

      setSavedSummary(
        result.summary ?? null,
      )
      router.refresh()
    } catch (error) {
      console.error(
        "Edit event dates error:",
        error,
      )
      setErrorCode("network")
    } finally {
      setSaving(false)
    }
  }

  const labels: Record<Field, string> = {
    startsAt: t("fields.startsAt"),
    endsAt: t("fields.endsAt"),
    salesStartAt: t("fields.salesStartAt"),
    salesEndAt: t("fields.salesEndAt"),
  }

  return (
    <section className="mt-6 rounded-3xl border border-white/10 bg-[#111316] p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#45dfff]/10 text-[#45dfff]">
          <CalendarClock
            aria-hidden="true"
            className="h-5 w-5"
          />
        </span>

        <div>
          <h2 className="text-base font-extrabold text-white">
            {t("title")}
          </h2>

          <p className="mt-1 max-w-xl text-xs leading-5 text-white/82">
            {status === "published"
              ? t("descriptionPublished")
              : t("description")}
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-6"
        noValidate
      >
        <div className="grid gap-5 sm:grid-cols-2">
          {FIELDS.map((field) => (
            <DateTimePicker
              key={field}
              id={`edit-${field}`}
              name={field}
              label={labels[field]}
              defaultValue={initial[field]}
              nowValue={
                field === "salesStartAt"
                  ? nowValue
                  : undefined
              }
              shortcuts={
                field === "salesEndAt"
                  ? [
                    {
                      label: t(
                        "salesEndAtEventEnd",
                      ),
                      value:
                        picked.endsAt,
                    },
                    {
                      label: t(
                        "salesEndAtEventStart",
                      ),
                      value:
                        picked.startsAt,
                    },
                  ]
                  : undefined
              }
              error={
                fieldErrors[field]
                  ? message(
                    fieldErrors[field] as string,
                  )
                  : null
              }
              onValueChange={(value) => {
                if (
                  field === "startsAt" ||
                  field === "endsAt"
                ) {
                  setPicked(
                    (current) => ({
                      ...current,
                      [field]: value,
                    }),
                  )
                }

                setSavedSummary(null)
                setFieldErrors(
                  (current) => {
                    if (!current[field]) {
                      return current
                    }

                    const next = {
                      ...current,
                    }

                    delete next[field]

                    return next
                  },
                )
              }}
            />
          ))}
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-h-5 text-sm">
            {errorCode && (
              <p
                role="alert"
                className="font-semibold text-red-200"
              >
                {message(errorCode)}
              </p>
            )}

            {savedSummary && (
              <p
                role="status"
                className="flex items-center gap-2 font-semibold text-[#c7ff1a]"
              >
                <CheckCircle2
                  aria-hidden="true"
                  className="h-4 w-4"
                />
                {savedSummary.emailsSent > 0
                  ? t("savedEmailed", {
                    count:
                      savedSummary.emailsSent,
                  })
                  : t("saved")}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#c7ff1a] px-6 text-sm font-black text-black transition hover:bg-[#d5ff52] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving && (
              <LoaderCircle
                aria-hidden="true"
                className="h-4 w-4 animate-spin"
              />
            )}
            {saving
              ? t("saving")
              : t("save")}
          </button>
        </div>
      </form>
    </section>
  )
}
