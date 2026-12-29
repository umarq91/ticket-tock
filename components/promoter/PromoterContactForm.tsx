"use client"

// "Prefer to talk first?" on /para-productores: a short form instead of a
// phone number. Saved and emailed to the TicketTock team; the promoter gets
// an automatic reply.

import {
  track,
} from "@vercel/analytics"
import {
  CheckCircle2,
  LoaderCircle,
} from "lucide-react"
import {
  useLocale,
  useTranslations,
} from "next-intl"
import {
  useState,
  type FormEvent,
} from "react"

const VOLUMES = [
  "first",
  "1-2",
  "3-5",
  "6+",
] as const

type Volume = (typeof VOLUMES)[number]

// Same session key the click tracker uses for ad tags.
const UTM_STORAGE_KEY = "tickettock-utm"

function storedUtm() {
  try {
    const raw =
      window.sessionStorage.getItem(
        UTM_STORAGE_KEY,
      )

    return raw
      ? (JSON.parse(raw) as Record<string, string>)
      : {}
  } catch {
    return {}
  }
}

const inputClass =
  "mt-2 h-12 w-full rounded-xl border border-white/15 bg-black/30 px-4 text-base text-white placeholder:text-white/40 focus:border-[#45dfff] focus:outline-none"

export function PromoterContactForm() {
  const t =
    useTranslations(
      "PromoterLanding.contactForm",
    )

  const locale =
    useLocale()

  const [
    volume,
    setVolume,
  ] = useState<Volume | null>(
    null,
  )

  const [
    status,
    setStatus,
  ] = useState<"idle" | "sending" | "sent">(
    "idle",
  )

  const [
    error,
    setError,
  ] = useState<string | null>(
    null,
  )

  async function submit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    const form =
      new FormData(
        event.currentTarget,
      )

    const name =
      String(form.get("name") ?? "").trim()

    const company =
      String(form.get("company") ?? "").trim()

    const email =
      String(form.get("email") ?? "").trim()

    if (name.length < 2) {
      setError(t("errors.name"))
      return
    }

    if (company.length < 2) {
      setError(t("errors.company"))
      return
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError(t("errors.email"))
      return
    }

    if (!volume) {
      setError(t("errors.volume"))
      return
    }

    setError(null)
    setStatus("sending")

    try {
      const response =
        await fetch(
          "/api/promoter-leads",
          {
            method: "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body:
              JSON.stringify({
                name,
                company,
                email,
                phone:
                  String(form.get("phone") ?? "").trim() || undefined,
                eventsPerMonth:
                  volume,
                message:
                  String(form.get("message") ?? "").trim() || undefined,
                locale,
                utm:
                  storedUtm(),
                website:
                  String(form.get("website") ?? ""),
              }),
          },
        )

      if (response.status === 429) {
        setError(t("errors.tooMany"))
        setStatus("idle")
        return
      }

      if (!response.ok) {
        setError(t("errors.failed"))
        setStatus("idle")
        return
      }

      track(
        "Promoter lead submitted",
        {
          volume,
        },
      )

      setStatus("sent")
    } catch {
      setError(t("errors.failed"))
      setStatus("idle")
    }
  }

  if (status === "sent") {
    return (
      <div className="rounded-3xl border border-[#e5ff24]/40 bg-[#e5ff24]/10 p-6 text-center sm:p-8">
        <CheckCircle2
          aria-hidden="true"
          className="mx-auto h-12 w-12 text-[#e5ff24]"
        />

        <h3 className="mt-4 text-2xl font-black text-white">
          {t("sentTitle")}
        </h3>

        <p className="mt-2 text-sm leading-relaxed text-white/80">
          {t("sentDescription")}
        </p>
      </div>
    )
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="rounded-3xl border border-white/10 bg-[#111316] p-6 sm:p-8"
    >
      <h3 className="text-2xl font-black text-white">
        {t("title")}
      </h3>

      <p className="mt-2 text-sm leading-relaxed text-white/75">
        {t("description")}
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-bold text-[#ff65d8]">
          {t("name")}
          <input
            name="name"
            autoComplete="name"
            maxLength={100}
            className={inputClass}
          />
        </label>

        <label className="block text-sm font-bold text-[#45dfff]">
          {t("company")}
          <input
            name="company"
            autoComplete="organization"
            maxLength={120}
            className={inputClass}
          />
        </label>

        <label className="block text-sm font-bold text-[#e5ff24]">
          {t("email")}
          <input
            name="email"
            type="email"
            autoComplete="email"
            maxLength={200}
            className={inputClass}
          />
        </label>

        <label className="block text-sm font-bold text-[#b46bff]">
          {t("phone")}
          <input
            name="phone"
            type="tel"
            autoComplete="tel"
            maxLength={40}
            placeholder="+56 9 1234 5678"
            className={inputClass}
          />
        </label>
      </div>

      <fieldset className="mt-5">
        <legend className="text-sm font-bold text-[#ff65d8]">
          {t("volume")}
        </legend>

        <div className="mt-2 flex flex-wrap gap-2">
          {VOLUMES.map(option => (
            <button
              key={option}
              type="button"
              aria-pressed={volume === option}
              onClick={() => setVolume(option)}
              className={`min-h-11 rounded-full px-4 text-sm font-bold transition-colors ${
                volume === option
                  ? "border border-[#e5ff24] bg-[#e5ff24]/15 text-[#e5ff24]"
                  : "border border-white/20 text-white hover:border-white/50"
              }`}
            >
              {t(`volumes.${option}`)}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="mt-5 block text-sm font-bold text-[#45dfff]">
        {t("message")}
        <textarea
          name="message"
          rows={3}
          maxLength={1000}
          className={`${inputClass} h-auto py-3`}
        />
      </label>

      {/* Hidden from people; bots fill it in. */}
      <div
        aria-hidden="true"
        className="absolute -left-[9999px] h-0 w-0 overflow-hidden"
      >
        <label>
          Website
          <input
            name="website"
            tabIndex={-1}
            autoComplete="off"
          />
        </label>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-4 text-sm font-semibold text-red-300"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={status === "sending"}
        className="mt-6 inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-[#e5ff24] px-7 text-[17px] font-black text-black transition-colors hover:bg-[#efff6b] disabled:opacity-60 sm:w-auto"
      >
        {status === "sending" && (
          <LoaderCircle
            aria-hidden="true"
            className="h-5 w-5 animate-spin"
          />
        )}
        {t("submit")}
      </button>

      <p className="mt-3 text-xs text-white/60">
        {t("privacy")}
      </p>
    </form>
  )
}
