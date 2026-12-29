// components/check-in/DoorGuestList.tsx
//
// Door control (Cantina item 8): the guest list for one event on the
// website. Search, check in with a tap (tap again to confirm), live
// counts refreshed every 20 seconds, print and CSV backup.

"use client"

import {
  CheckCircle2,
  Download,
  LoaderCircle,
  Printer,
  Search,
} from "lucide-react"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import {
  useLocale,
  useTranslations,
} from "next-intl"

import { TabPill } from "@/components/motion"
import { BackLink } from "@/components/ui/Page"
import {
  normalizeSearch,
} from "@/lib/checkin/doorRules"

interface DoorTicketRow {
  publicId: string
  code: string
  ticketNumber: number
  name: string | null
  email: string | null
  tierName: string | null
  status: "active" | "used" | "listed_for_resale"
  checkedInAt: string | null
}

interface DoorCounts {
  sold: number
  checkedIn: number
  toCome: number
}

interface DoorEventInfo {
  title: string | null
  startsAt: string
  timezone: string
  venueName: string | null
  city: string | null
}

type Filter = "all" | "toCome" | "in"

const REFRESH_MS = 20_000
const CONFIRM_MS = 4_000

export function DoorGuestList({
  eventId,
  event,
  initialCounts,
  initialTickets,
  showsFullNames,
  generatedAt,
}: {
  eventId: string
  event: DoorEventInfo
  initialCounts: DoorCounts
  initialTickets: DoorTicketRow[]
  showsFullNames: boolean
  generatedAt: string
}) {
  const t = useTranslations("DoorList")
  const locale = useLocale()

  const [tickets, setTickets] = useState(initialTickets)
  const [counts, setCounts] = useState(initialCounts)
  const [updatedAt, setUpdatedAt] = useState(generatedAt)
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const [confirming, setConfirming] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<
    { tone: "ok" | "error"; text: string } | null
  >(null)
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Bumped by every check-in, so a refresh that started before one never
  // puts an older list back.
  const version = useRef(0)

  const time = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        timeZone: event.timezone,
        hour: "2-digit",
        minute: "2-digit",
      }),
    [locale, event.timezone],
  )

  const eventDate = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        timeZone: event.timezone,
        weekday: "long",
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(event.startsAt)),
    [locale, event.timezone, event.startsAt],
  )

  const refresh = useCallback(async () => {
    const startedAt = version.current

    try {
      const response = await fetch(
        `/api/promoter/check-in/events/${eventId}/door-list`,
        { cache: "no-store" },
      )
      const result = await response.json().catch(() => null)

      if (response.ok && result?.ok && startedAt === version.current) {
        setTickets(result.data.tickets)
        setCounts(result.data.counts)
        setUpdatedAt(result.data.generatedAt)
      }
    } catch {
      // Offline for a moment: keep the list we have.
    }
  }, [eventId])

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        void refresh()
      }
    }, REFRESH_MS)

    return () => clearInterval(timer)
  }, [refresh])

  useEffect(() => () => {
    if (confirmTimer.current) clearTimeout(confirmTimer.current)
  }, [])

  const visible = useMemo(() => {
    const needle = normalizeSearch(query).replace(/^#/, "")

    return tickets.filter((ticket) => {
      if (filter === "toCome" && ticket.status === "used") return false
      if (filter === "in" && ticket.status !== "used") return false
      if (!needle) return true

      return [
        ticket.name,
        ticket.email,
        ticket.code,
        ticket.tierName,
      ].some(
        (value) => value && normalizeSearch(value).includes(needle),
      )
    })
  }, [tickets, query, filter])

  async function checkIn(ticket: DoorTicketRow) {
    if (confirming !== ticket.publicId) {
      setConfirming(ticket.publicId)
      if (confirmTimer.current) clearTimeout(confirmTimer.current)
      confirmTimer.current = setTimeout(
        () => setConfirming(null),
        CONFIRM_MS,
      )
      return
    }

    setConfirming(null)
    setBusy(ticket.publicId)
    setMessage(null)
    version.current += 1

    try {
      const response = await fetch(
        `/api/promoter/check-in/events/${eventId}/check-ins`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: [{ publicId: ticket.publicId }],
          }),
        },
      )
      const result = await response.json().catch(() => null)

      if (!response.ok || !result?.ok) {
        setMessage({
          tone: "error",
          text: t(`errors.${errorKey(result?.error?.code)}`),
        })
        return
      }

      const outcome = result.data.results?.[0]
      setCounts(result.data.counts)

      if (
        outcome?.outcome === "checked_in" ||
        outcome?.outcome === "already_used"
      ) {
        setTickets((current) =>
          current.map((row) =>
            row.publicId === ticket.publicId
              ? {
                ...row,
                status: "used",
                checkedInAt: outcome.checkedInAt ?? row.checkedInAt,
              }
              : row,
          ),
        )
      }

      setMessage(
        outcome?.outcome === "checked_in"
          ? {
            tone: "ok",
            text: t("checkedIn", {
              name: ticket.name ?? ticket.code,
            }),
          }
          : {
            tone: "error",
            text: t(`outcomes.${outcomeKey(outcome?.outcome)}`, {
              time: outcome?.checkedInAt
                ? time.format(new Date(outcome.checkedInAt))
                : "",
            }),
          },
      )
    } catch {
      setMessage({ tone: "error", text: t("errors.network") })
    } finally {
      version.current += 1
      setBusy(null)
    }
  }

  return (
    <div>
      <div className="print:hidden">
        <BackLink href="/dashboard/check-in" label={t("back")} />
      </div>

      <header className="pb-6 pt-4 print:p-0">
        <h1 className="tt-display text-balance text-4xl leading-[1.08] text-white print:text-2xl print:text-black">
          {event.title ?? t("untitled")}
        </h1>
        <p className="mt-2 text-base leading-6 text-muted print:text-sm print:text-black">
          {eventDate}
          {event.venueName ? ` · ${event.venueName}` : ""}
          {event.city ? `, ${event.city}` : ""}
        </p>
        {/* On screen the filters carry these numbers. */}
        <p className="hidden text-sm font-bold text-black print:mt-2 print:block">
          {t("counts.sold")}: {counts.sold} · {t("counts.in")}: {counts.checkedIn} · {t("counts.toCome")}: {counts.toCome}
        </p>
      </header>

      <div className="space-y-3 print:hidden">
        <label className="relative block">
          <span className="sr-only">{t("searchLabel")}</span>
          <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(changeEvent) => setQuery(changeEvent.target.value)}
            placeholder={t("searchPlaceholder")}
            className="tt-field !min-h-14 !pl-12"
          />
        </label>

        <TabPill
          label={t("filters.label")}
          value={filter}
          onChange={(value) => setFilter(value as Filter)}
          items={[
            { value: "all", label: t("filters.all", { count: counts.sold }) },
            { value: "toCome", label: t("filters.toCome", { count: counts.toCome }) },
            { value: "in", label: t("filters.in", { count: counts.checkedIn }) },
          ]}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 text-sm">
        <p className="text-muted print:text-black">
          {t("updated", { time: time.format(new Date(updatedAt)) })}
          {showsFullNames ? "" : ` · ${t("shortNames")}`}
        </p>
        <div className="flex flex-wrap gap-x-6 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-11 items-center gap-2 font-semibold text-white hover:text-lime"
          >
            <Printer aria-hidden className="size-4 text-lime" />{t("print")}
          </button>
          <a
            href={`/api/promoter/check-in/events/${eventId}/door-list?format=csv`}
            className="inline-flex min-h-11 items-center gap-2 font-semibold text-white hover:text-lime"
          >
            <Download aria-hidden className="size-4 text-lime" />{t("download")}
          </a>
        </div>
      </div>

      {message ? (
        <p
          role="status"
          className={`sticky top-20 z-10 mt-3 rounded-md px-4 py-3 text-base font-bold text-black print:hidden ${
            message.tone === "ok" ? "bg-lime" : "bg-danger"
          }`}
        >
          {message.text}
        </p>
      ) : null}

      {visible.length === 0 ? (
        <p className="mt-3 border-y border-line py-8 text-center text-base text-muted">
          {tickets.length === 0 ? t("empty") : t("noMatches")}
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-line border-y border-line print:divide-black/20 print:border-black/30 print:bg-white">
          {visible.map((ticket) => (
            <li
              key={ticket.publicId}
              className="flex items-center gap-3 py-3 print:break-inside-avoid print:py-1.5"
            >
              <span
                aria-hidden
                className="hidden h-4 w-4 shrink-0 rounded border border-black print:inline-block"
              />

              <div className="min-w-0 flex-1">
                <p className="break-words text-base font-bold text-white print:text-black">
                  {ticket.name ?? t("noName")}
                </p>
                <p className="mt-0.5 break-words text-sm leading-5 text-muted print:text-xs print:text-black">
                  {[
                    ticket.tierName,
                    ticket.code,
                    ticket.email,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>

              {ticket.status === "used" ? (
                <span className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-lime print:text-black">
                  <CheckCircle2 aria-hidden className="size-4" />
                  {t("inAt", {
                    time: ticket.checkedInAt
                      ? time.format(new Date(ticket.checkedInAt))
                      : "",
                  })}
                </span>
              ) : ticket.status === "listed_for_resale" ? (
                <span className="shrink-0 max-w-32 text-right text-sm font-semibold text-danger print:text-black">
                  {t("listed")}
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void checkIn(ticket)}
                  className={`tt-primary min-h-12 max-w-40 shrink-0 print:hidden ${
                    confirming === ticket.publicId ? "!bg-warning" : ""
                  }`}
                >
                  {busy === ticket.publicId ? (
                    <LoaderCircle aria-hidden className="size-4 animate-spin" />
                  ) : null}
                  {confirming === ticket.publicId
                    ? t("confirm")
                    : t("checkIn")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const KNOWN_ERRORS = [
  "event_access_denied",
  "promoter_not_approved",
  "event_not_checkable",
  "authentication_required",
] as const

function errorKey(code: unknown) {
  return KNOWN_ERRORS.includes(code as (typeof KNOWN_ERRORS)[number])
    ? (code as string)
    : "generic"
}

const KNOWN_OUTCOMES = [
  "already_used",
  "not_valid",
  "check_in_not_open",
  "check_in_closed",
  "not_found",
] as const

function outcomeKey(outcome: unknown) {
  return KNOWN_OUTCOMES.includes(outcome as (typeof KNOWN_OUTCOMES)[number])
    ? (outcome as string)
    : "not_found"
}
